import { tag, tagGroup, formatNumber, formatDate, cleanCnpj, DFeError } from '@brasil-fiscal/core';
import { NFSeXmlBuilder } from '../../contracts/NFSeXmlBuilder';
import type {
  DPSProps,
  EnderecoDPS,
  EnderecoSimplesDPS,
  IdentificacaoDPS,
  PessoaDPS,
  ComercioExteriorDPS,
  AjusteBaseCalculoDPS,
  ValoresDPS,
  IBSCBSDps
} from '../../domain/dps';
import type { LeiauteNFSe } from '../../shared/constants/adn-urls';
import { gerarIdDps, normalizeSerieDps } from '../../shared/helpers/dps-id';

const DPS_NAMESPACE = 'http://www.sped.fazenda.gov.br/nfse';
// versao da raiz <DPS>: o XSD 1.01 aceita 1.00|1.01 (a lib sempre mandou 1.00); o 1.02 so aceita 1.02.
const VERSAO_DPS: Record<LeiauteNFSe, string> = { '1.01': '1.00', '1.02': '1.02' };
const VER_APLIC_PADRAO = '1.00';

function onlyDigits(v: string): string {
  return v.replace(/\D/g, '');
}

/** Chave da NFS-e: 50 posicoes, alfanumericas no leiaute 1.02 (NT 009). */
function chaveNFSe(v: string): string {
  return v.toUpperCase().replace(/[^0-9A-Z]/g, '');
}

/** Valor monetario/percentual com 2 casas (TSDec*V2); undefined omite a tag. */
const dec = (v?: number) => (v === undefined ? undefined : formatNumber(v, 2));

// Elemento nDPS não aceita zero à esquerda (TSNumDPS: [1-9]{1}[0-9]{0,14}).
// O zero-padding vale só para o Id; o elemento vai com o número "cru".
function numeroDpsElemento(v: string | number): string {
  const d = onlyDigits(String(v)).replace(/^0+/, '');
  return d === '' ? '0' : d;
}

function dataCompetencia(date: Date): string {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/** Choice CNPJ | CPF | NIF | cNaoNIF; '' quando nada foi informado. */
function identificacao(p: IdentificacaoDPS): string {
  if (p.cnpj) return tag('CNPJ', cleanCnpj(p.cnpj));
  if (p.cpf) return tag('CPF', onlyDigits(p.cpf));
  if (p.nif) return tag('NIF', p.nif.trim());
  if (p.codigoNaoNIF !== undefined) return tag('cNaoNIF', p.codigoNaoNIF);
  return '';
}

// end (TCEndereco): (endNac(cMun, CEP) | endExt) xLgr nro [xCpl] xBairro.
// O choice endNac|endExt é obrigatório dentro de <end>: sem IBGE (7) + CEP (8) válidos
// (ou endExt) o grupo inteiro é omitido — <end> sem endNac dá E1235 no ADN.
function buildEndereco(e?: EnderecoDPS): string {
  const lgr = e?.logradouro?.trim();
  const bairro = e?.bairro?.trim();
  if (!e || !lgr || !bairro) return '';
  let local: string;
  if (e.exterior) {
    local = tagGroup(
      'endExt',
      tag('cPais', e.exterior.codigoPais) +
        tag('cEndPost', e.exterior.codigoPostal) +
        tag('xCidade', e.exterior.cidade) +
        tag('xEstProvReg', e.exterior.estadoProvincia)
    );
  } else {
    const cMun = onlyDigits(e.codigoMunicipio ?? '');
    const cep = onlyDigits(e.cep ?? '');
    if (cMun.length !== 7 || cep.length !== 8) return '';
    local = tagGroup('endNac', tag('cMun', cMun) + tag('CEP', cep));
  }
  return tagGroup(
    'end',
    local +
      tag('xLgr', lgr) +
      tag('nro', e.numero?.trim() || 'S/N') +
      tag('xCpl', e.complemento?.trim()) +
      tag('xBairro', bairro)
  );
}

/** end de obra/evento: (CEP | endExt sem país) xLgr nro [xCpl] xBairro. */
function buildEnderecoSimples(e: EnderecoSimplesDPS): string {
  const local = e.exterior
    ? tagGroup(
        'endExt',
        tag('cEndPost', e.exterior.codigoPostal) +
          tag('xCidade', e.exterior.cidade) +
          tag('xEstProvReg', e.exterior.estadoProvincia)
      )
    : tag('CEP', onlyDigits(e.cep ?? ''));
  return tagGroup(
    'end',
    local + tag('xLgr', e.logradouro) + tag('nro', e.numero) + tag('xCpl', e.complemento) + tag('xBairro', e.bairro)
  );
}

/** TCInfoPessoa: id, CAEPF, IM, xNome, end, fone, email. '' sem identificação. */
function buildPessoa(nome: string, p?: PessoaDPS): string {
  if (!p) return '';
  const id = identificacao(p);
  if (!id) return '';
  return tagGroup(
    nome,
    id +
      tag('CAEPF', p.caepf ? onlyDigits(p.caepf) : undefined) +
      tag('IM', p.inscricaoMunicipal) +
      tag('xNome', p.nome) +
      buildEndereco(p.endereco) +
      tag('fone', p.telefone ? onlyDigits(p.telefone) : undefined) +
      tag('email', p.email)
  );
}

export type NFSeXmlBuilderOptions = {
  /** Leiaute da DPS. Default '1.01'. */
  readonly leiaute?: LeiauteNFSe;
};

export class DefaultNFSeXmlBuilder implements NFSeXmlBuilder {
  private readonly leiaute: LeiauteNFSe;

  constructor(options: NFSeXmlBuilderOptions = {}) {
    this.leiaute = options.leiaute ?? '1.01';
  }

  private get v102(): boolean {
    return this.leiaute === '1.02';
  }

  /** Campo que só existe em um dos leiautes: erro claro em vez de XML inválido. */
  private exige(leiaute: LeiauteNFSe, campo: string, presente: boolean): void {
    if (presente && this.leiaute !== leiaute) {
      throw new DFeError(`${campo} só existe no leiaute ${leiaute} da DPS (configure leiaute: '${leiaute}')`);
    }
  }

  build(dps: DPSProps): string {
    const v102 = this.v102;
    const dhEmi = dps.dataEmissao ?? new Date();
    const ambiente = dps.ambiente ?? 2;
    const cLocEmi = dps.codigoMunicipioEmissor ?? '';
    const prestDoc = dps.prestador.cnpj ?? dps.prestador.cpf ?? '';
    const tpInsc: 1 | 2 = dps.prestador.cnpj ? 2 : 1;

    this.exige('1.02', 'ibsCbs.imovel', !!dps.ibsCbs?.imovel);
    this.exige('1.02', 'ibsCbs.bensMoveis', !!dps.ibsCbs?.bensMoveis?.length);
    this.exige('1.02', 'ibsCbs.condominios', !!dps.ibsCbs?.condominios);
    this.exige('1.02', 'valores.ajusteBaseCalculo', !!dps.valores.ajusteBaseCalculo);
    this.exige('1.02', 'servico.evento.codigoMunicipio', !!dps.servico.evento?.codigoMunicipio);
    if (!v102 && dps.destinatario && !dps.ibsCbs) {
      throw new DFeError('no leiaute 1.01 o destinatario (dest) fica dentro do grupo IBSCBS: informe ibsCbs');
    }
    if (!v102 && dps.ibsCbs && !dps.ibsCbs.cIndOp) {
      throw new DFeError('ibsCbs.cIndOp é obrigatório no leiaute 1.01');
    }

    const id = gerarIdDps({
      codigoMunicipio: cLocEmi,
      tipoInscricao: tpInsc,
      documento: prestDoc,
      serie: dps.serie,
      numeroDps: dps.numero
    });

    const p = dps.prestador;
    // regTrib é obrigatório no prest e exige opSimpNac + regEspTrib (regApTribSN é opcional).
    const regTrib = tagGroup(
      'regTrib',
      tag('opSimpNac', p.optanteSimplesNacional ?? 1) +
        (p.regimeApuracaoSN !== undefined ? tag('regApTribSN', p.regimeApuracaoSN) : '') +
        tag('regEspTrib', p.regimeEspecialTributacao ?? 0)
    );
    const prest = tagGroup(
      'prest',
      identificacao(p) +
        tag('CAEPF', p.caepf ? onlyDigits(p.caepf) : undefined) +
        tag('IM', p.inscricaoMunicipal) +
        tag('xNome', p.nome) +
        buildEndereco(p.endereco) +
        tag('fone', p.telefone ? onlyDigits(p.telefone) : undefined) +
        tag('email', p.email) +
        regTrib
    );

    // toma (TCInfoPessoa) exige identificação como 1º elemento no XSD. Sem documento,
    // o grupo é OMITIDO — NFS-e a consumidor não identificado — para não gerar
    // <toma> sem id (rejeição E1235).
    const toma = buildPessoa('toma', dps.tomador);
    const dest = this.buildDestinatario(dps);
    const interm = buildPessoa('interm', dps.intermediario);

    const subst = dps.substituicao
      ? tagGroup(
          'subst',
          tag('chSubstda', chaveNFSe(dps.substituicao.chaveSubstituida)) +
            (dps.substituicao.cMotivo !== undefined ? tag('cMotivo', dps.substituicao.cMotivo) : '') +
            tag('xMotivo', dps.substituicao.xMotivo)
        )
      : '';

    // 1.02 (NT 009): finNFSe e indDest saem de IBSCBS e viram obrigatorios em infDPS.
    // Sem grupo IBS/CBS: NFS-e regular (0); indDest 1 só quando há destinatário.
    const indDest = dps.ibsCbs?.indDest ?? (dps.destinatario ? 1 : 0);
    const infDPS =
      `<infDPS Id="${id}">` +
      tag('tpAmb', ambiente) +
      tag('dhEmi', formatDate(dhEmi)) +
      tag('verAplic', dps.versaoAplicativo ?? VER_APLIC_PADRAO) +
      tag('serie', normalizeSerieDps(dps.serie)) +
      tag('nDPS', numeroDpsElemento(dps.numero)) +
      tag('dCompet', dps.competencia ?? dataCompetencia(dhEmi)) +
      tag('tpEmit', dps.tipoEmitente ?? 1) +
      tag('cMotivoEmisTI', dps.motivoEmissaoTomadorIntermediario) +
      (v102 ? tag('finNFSe', dps.ibsCbs?.finNFSe ?? '0') : '') +
      tag('chNFSeRej', dps.chaveNFSeRejeitada ? chaveNFSe(dps.chaveNFSeRejeitada) : undefined) +
      tag('cLocEmi', cLocEmi) +
      subst +
      prest +
      toma +
      (v102 ? tag('indDest', indDest) + dest : '') +
      interm +
      this.buildServico(dps) +
      this.buildValores(dps.valores) +
      (v102 ? this.buildIBSCBS102(dps.ibsCbs) : this.buildIBSCBS101(dps.ibsCbs, dest)) +
      `</infDPS>`;

    return (
      `<?xml version="1.0" encoding="UTF-8"?>` +
      `<DPS xmlns="${DPS_NAMESPACE}" versao="${VERSAO_DPS[this.leiaute]}">` +
      infDPS +
      `</DPS>`
    );
  }

  private buildDestinatario(dps: DPSProps): string {
    const d = dps.destinatario;
    if (!d) return '';
    return tagGroup(
      'dest',
      identificacao(d) +
        tag('xNome', d.nome) +
        buildEndereco(d.endereco) +
        tag('fone', d.telefone ? onlyDigits(d.telefone) : undefined) +
        tag('email', d.email)
    );
  }

  private buildServico(dps: DPSProps): string {
    const s = dps.servico;
    const locPrest = tagGroup(
      'locPrest',
      s.codigoMunicipioPrestacao
        ? tag('cLocPrestacao', s.codigoMunicipioPrestacao)
        : tag('cPaisPrestacao', s.codigoPaisPrestacao)
    );
    // Ordem do cServ mudou no 1.02: xDescServ passou para o fim.
    const descricao = tag('xDescServ', s.descricao);
    const cServ = tagGroup(
      'cServ',
      tag('cTribNac', s.codigoTributacaoNacional) +
        tag('cTribMun', s.codigoTributacaoMunicipal) +
        (this.v102 ? '' : descricao) +
        tag('cNBS', s.codigoNbs ? onlyDigits(s.codigoNbs) : undefined) +
        tag('cIntContrib', s.codigoInterno) +
        (this.v102 ? descricao : '')
    );

    const o = s.obra;
    const obra = o
      ? tagGroup(
          'obra',
          tag('inscImobFisc', o.inscricaoImobiliaria) +
            (o.codigoObra
              ? tag('cObra', o.codigoObra)
              : o.cib
                ? tag('cCIB', o.cib)
                : o.endereco
                  ? buildEnderecoSimples(o.endereco)
                  : '')
        )
      : '';

    const ev = s.evento;
    const evento = ev
      ? tagGroup(
          'atvEvento',
          tag('xNome', ev.nome) +
            tag('dtIni', ev.dataInicio) +
            tag('dtFim', ev.dataFim) +
            tag('cMun', ev.codigoMunicipio) +
            (ev.identificacao
              ? tag('idAtvEvt', ev.identificacao)
              : ev.endereco
                ? buildEnderecoSimples(ev.endereco)
                : '')
        )
      : '';

    const ic = s.informacoesComplementares;
    const infoCompl = ic
      ? tagGroup(
          'infoCompl',
          tag('idDocTec', ic.documentoTecnico) +
            tag('docRef', ic.documentoReferencia) +
            tag('xPed', ic.pedido) +
            (ic.itensPedido?.length ? tagGroup('gItemPed', ic.itensPedido.map((i) => tag('xItemPed', i)).join('')) : '') +
            tag('xInfComp', ic.texto)
        )
      : '';

    return tagGroup('serv', locPrest + cServ + this.buildComExt(s.comercioExterior) + obra + evento + infoCompl);
  }

  private buildComExt(c?: ComercioExteriorDPS): string {
    if (!c) return '';
    const so102 = ['numeroFatura', 'valorFatura', 'numeroDUIMP', 'numeroDUE', 'numeroContratoCambio'] as const;
    const so101 = ['valorServicoMoeda', 'numeroDI', 'numeroRE'] as const;
    for (const k of so102) this.exige('1.02', `servico.comercioExterior.${k}`, c[k] !== undefined);
    for (const k of so101) this.exige('1.01', `servico.comercioExterior.${k}`, c[k] !== undefined);
    if (!this.v102 && c.valorServicoMoeda === undefined) {
      throw new DFeError('servico.comercioExterior.valorServicoMoeda é obrigatório no leiaute 1.01');
    }
    return tagGroup(
      'comExt',
      tag('mdPrestacao', c.modoPrestacao) +
        tag('vincPrest', c.vinculo) +
        tag('tpMoeda', c.moeda) +
        tag('vServMoeda', dec(c.valorServicoMoeda)) +
        tag('nFatura', c.numeroFatura) +
        tag('vFatura', dec(c.valorFatura)) +
        tag('mecAFComexP', c.mecanismoApoioPrestador) +
        tag('mecAFComexT', c.mecanismoApoioTomador) +
        tag('movTempBens', c.movimentacaoTemporariaBens) +
        tag('nDI', c.numeroDI) +
        tag('nRE', c.numeroRE) +
        tag('nDUIMP', c.numeroDUIMP) +
        tag('nDUE', c.numeroDUE) +
        tag('mdic', c.enviarMdic) +
        tag('nContCambio', c.numeroContratoCambio)
    );
  }

  private buildValores(v: ValoresDPS): string {
    const vServPrest = tagGroup('vServPrest', tag('vReceb', dec(v.valorRecebido)) + tag('vServ', dec(v.valorServico)));
    const descontos =
      v.descontoIncondicionado !== undefined || v.descontoCondicionado !== undefined
        ? tagGroup(
            'vDescCondIncond',
            tag('vDescIncond', dec(v.descontoIncondicionado)) + tag('vDescCond', dec(v.descontoCondicionado))
          )
        : '';

    const bm = v.beneficioMunicipal;
    // tpRetISSQN é obrigatório (TCTribMunicipal); default 1 = Não retido.
    const tribMun = tagGroup(
      'tribMun',
      tag('tribISSQN', v.tributacaoISSQN ?? 1) +
        tag('cPaisResult', v.paisResultado) +
        tag('tpImunidade', v.tipoImunidade) +
        (v.exigibilidadeSuspensa
          ? tagGroup(
              'exigSusp',
              tag('tpSusp', v.exigibilidadeSuspensa.tipo) + tag('nProcesso', v.exigibilidadeSuspensa.processo)
            )
          : '') +
        (bm
          ? tagGroup(
              'BM',
              tag('nBM', bm.numero) + tag('vRedBCBM', dec(bm.valorReducao)) + tag('pRedBCBM', dec(bm.percentualReducao))
            )
          : '') +
        tag('tpRetISSQN', v.retencaoISSQN ?? 1) +
        tag('pAliq', dec(v.aliquotaISSQN))
    );

    const f = v.tributosFederais;
    const pc = f?.pisCofins;
    const tribFed = f
      ? tagGroup(
          'tribFed',
          (pc
            ? tagGroup(
                'piscofins',
                tag('CST', pc.cst) +
                  tag('vBCPisCofins', dec(pc.baseCalculo)) +
                  tag('pAliqPis', dec(pc.aliquotaPis)) +
                  tag('pAliqCofins', dec(pc.aliquotaCofins)) +
                  tag('vPis', dec(pc.valorPis)) +
                  tag('vCofins', dec(pc.valorCofins)) +
                  tag('tpRetPisCofins', pc.tipoRetencao)
              )
            : '') +
            tag('vRetCP', dec(f.retencaoCP)) +
            tag('vRetIRRF', dec(f.retencaoIRRF)) +
            tag('vRetCSLL', dec(f.retencaoCSLL))
        )
      : '';

    return tagGroup(
      'valores',
      vServPrest +
        descontos +
        this.buildAjusteBC(v.ajusteBaseCalculo) +
        tagGroup('trib', tribMun + tribFed + this.buildTotTrib(v))
    );
  }

  // totTrib é obrigatório dentro de trib; sem nenhuma forma informada, usa indTotTrib=0 (não informar).
  private buildTotTrib(v: ValoresDPS): string {
    const formas = [v.percentualTotalTributosSN, v.totalTributosValores, v.totalTributosPercentuais].filter(
      (x) => x !== undefined
    );
    if (formas.length > 1) {
      throw new DFeError(
        'informe só um entre percentualTotalTributosSN, totalTributosValores e totalTributosPercentuais'
      );
    }
    let conteudo = tag('indTotTrib', 0);
    if (v.percentualTotalTributosSN !== undefined) {
      conteudo = tag('pTotTribSN', formatNumber(v.percentualTotalTributosSN, 2));
    } else if (v.totalTributosValores) {
      const t = v.totalTributosValores;
      conteudo = tagGroup(
        'vTotTrib',
        tag('vTotTribFed', dec(t.federal)) + tag('vTotTribEst', dec(t.estadual)) + tag('vTotTribMun', dec(t.municipal))
      );
    } else if (v.totalTributosPercentuais) {
      const t = v.totalTributosPercentuais;
      conteudo = tagGroup(
        'pTotTrib',
        tag('pTotTribFed', dec(t.federal)) + tag('pTotTribEst', dec(t.estadual)) + tag('pTotTribMun', dec(t.municipal))
      );
    }
    return tagGroup('totTrib', conteudo);
  }

  /** vAjusteBC (1.02): (pAjusteBCISSQN | vAjusteBCISSQN) [documentos] [vAjusteBCIBSCBSComExt]. */
  private buildAjusteBC(a?: AjusteBaseCalculoDPS): string {
    if (!a) return '';
    if (a.percentualISSQN !== undefined && a.valorISSQN !== undefined) {
      throw new DFeError('ajusteBaseCalculo: informe percentualISSQN ou valorISSQN, não os dois');
    }
    const docs = a.documentos?.length
      ? tagGroup(
          'documentos',
          a.documentos
            .map((d) => {
              const origem = d.dfeNacional
                ? tagGroup(
                    'dFeNacional',
                    tag('tipoChaveDFe', d.dfeNacional.tipoChave) +
                      tag('xTipoChaveDFe', d.dfeNacional.descricaoTipoChave) +
                      tag('chaveDFe', d.dfeNacional.chave)
                  )
                : d.docFiscalOutro
                  ? tagGroup(
                      'docFiscalOutro',
                      tag('cMunDocFiscal', d.docFiscalOutro.codigoMunicipio) +
                        tag('nDocFiscal', d.docFiscalOutro.numero) +
                        tag('xDocFiscal', d.docFiscalOutro.descricao)
                    )
                  : d.docOutro
                    ? tagGroup('docOutro', tag('nDoc', d.docOutro.numero) + tag('xDoc', d.docOutro.descricao))
                    : '';
              return tagGroup(
                'docAjusteBC',
                tag('tpAjusteBC', d.tipo) +
                  tag('xTpAjusteBC', d.descricaoTipo) +
                  tag('vTotDoc', dec(d.valorTotalDocumento)) +
                  tag('vAjusteAplic', dec(d.valorAjusteAplicado)) +
                  tag('dtEmiDoc', d.dataEmissao) +
                  tag('dtCompDoc', d.dataCompetencia) +
                  origem +
                  buildPessoa('fornec', d.fornecedor)
              );
            })
            .join('')
        )
      : '';
    return tagGroup(
      'vAjusteBC',
      tag('pAjusteBCISSQN', dec(a.percentualISSQN)) +
        tag('vAjusteBCISSQN', dec(a.valorISSQN)) +
        docs +
        tag('vAjusteBCIBSCBSComExt', dec(a.valorIBSCBSComercioExterior))
    );
  }

  /** gIBSCBS opcional: cCredPres, gTribRegular, gDif. */
  private gIBSCBS(ibs: IBSCBSDps): string {
    const conteudo =
      tag('cCredPres', ibs.creditoPresumido) +
      (ibs.tributacaoRegular
        ? tagGroup(
            'gTribRegular',
            tag('CSTReg', ibs.tributacaoRegular.cst) + tag('cClassTribReg', ibs.tributacaoRegular.cClassTrib)
          )
        : '') +
      (ibs.diferimento
        ? tagGroup(
            'gDif',
            tag('pDifUF', dec(ibs.diferimento.percentualUF)) +
              tag('pDifMun', dec(ibs.diferimento.percentualMun)) +
              tag('pDifCBS', dec(ibs.diferimento.percentualCBS))
          )
        : '');
    return conteudo;
  }

  /** Campos comuns do início do IBSCBS: indFinal, cIndOp, tpOper, gRefNFSe, tpEnteGov. */
  private ibsCabecalho(ibs: IBSCBSDps): string {
    return (
      tag('indFinal', ibs.indicadorConsumidorFinal) +
      tag('cIndOp', ibs.cIndOp) +
      tag('tpOper', ibs.tipoOperacao) +
      (ibs.referenciasNFSe?.length
        ? tagGroup('gRefNFSe', ibs.referenciasNFSe.map((c) => tag('refNFSe', chaveNFSe(c))).join(''))
        : '') +
      tag('tpEnteGov', ibs.tipoEnteGovernamental)
    );
  }

  /** Leiaute 1.01: finNFSe ... indDest dest + valores/trib/gIBSCBS(CST, cClassTrib, ...). */
  private buildIBSCBS101(ibs: IBSCBSDps | undefined, dest: string): string {
    if (!ibs) return '';
    const gIBSCBS = tagGroup('gIBSCBS', tag('CST', ibs.cst) + tag('cClassTrib', ibs.cClassTrib) + this.gIBSCBS(ibs));
    const valores = tagGroup('valores', tagGroup('trib', gIBSCBS));
    const cab = this.ibsCabecalho(ibs);
    // finNFSe vem antes de indFinal; indDest/dest depois de tpEnteGov.
    return tagGroup('IBSCBS', tag('finNFSe', ibs.finNFSe) + cab + tag('indDest', ibs.indDest) + dest + valores);
  }

  /** Leiaute 1.02: cabeçalho, imovel, bensMoveis, condominios, valores/trib(CST, cClassTrib, gIBSCBS). */
  private buildIBSCBS102(ibs?: IBSCBSDps): string {
    if (!ibs) return '';
    const g = this.gIBSCBS(ibs);
    const trib = tagGroup('trib', tag('CST', ibs.cst) + tag('cClassTrib', ibs.cClassTrib) + (g ? tagGroup('gIBSCBS', g) : ''));

    const im = ibs.imovel;
    const imovel = im
      ? tagGroup(
          'imovel',
          tag('cMun', im.codigoMunicipio) +
            (im.locacao
              ? tagGroup(
                  'gLocacao',
                  tag('pCopropriedade', dec(im.locacao.percentualCopropriedade)) +
                    tag('vTotOper', dec(im.locacao.valorTotalOperacao)) +
                    tag('vDescIncondTot', dec(im.locacao.descontoIncondicionadoTotal)) +
                    tag('vDescCondTot', dec(im.locacao.descontoCondicionadoTotal)) +
                    tag('dVencOrig', im.locacao.vencimentoOriginal)
                )
              : '') +
            (im.unidades ?? [])
              .map((u) =>
                tagGroup(
                  'gUnidImob',
                  tag('inscImobFisc', u.inscricaoImobiliaria) +
                    (u.cib
                      ? tag('cCIB', u.cib)
                      : u.endereco
                        ? tagGroup(
                            'end',
                            tag('CEP', onlyDigits(u.endereco.cep)) +
                              tag('xLgr', u.endereco.logradouro) +
                              tag('nro', u.endereco.numero) +
                              tag('xCpl', u.endereco.complemento) +
                              tag('xBairro', u.endereco.bairro)
                          )
                        : '') +
                    (u.ajustes ?? [])
                      .map((a) =>
                        tagGroup(
                          'gAjusteBCLocImoveis',
                          tag('tpAjusteBCLocImoveis', a.tipo) +
                            tag('xTpAjusteBCLocImoveis', a.descricaoTipo) +
                            tag('vAjusteBCLocImoveis', dec(a.valor))
                        )
                      )
                      .join('')
                )
              )
              .join('')
        )
      : '';

    const bens = (ibs.bensMoveis ?? [])
      .map((b) =>
        tagGroup(
          'bensMoveis',
          tag('cNCMBemMovel', onlyDigits(b.ncm)) + tag('xNCMBemMovel', b.descricao) + tag('qtdNCMBemMovel', b.quantidade)
        )
      )
      .join('');

    const c = ibs.condominios;
    const condominios = c
      ? tagGroup(
          'condominios',
          tag('dVencOrig', c.vencimentoOriginal) +
            c.cobrancas
              .map((cb) =>
                tagGroup(
                  'gCobranca',
                  tag('tpCobranca', cb.tipo) +
                    tag('xTpCobranca', cb.descricaoTipo) +
                    tag('vCobranca', dec(cb.valor)) +
                    (cb.detalhes ?? [])
                      .map((d) =>
                        tagGroup(
                          'gDetCobranca',
                          tag('tpDetCobranca', d.tipo) + tag('xTpDetCobranca', d.descricaoTipo) + tag('vDetCobranca', dec(d.valor))
                        )
                      )
                      .join('')
                )
              )
              .join('') +
            (c.descontos ?? [])
              .map((d) =>
                tagGroup('gDesconto', tag('tpDesconto', d.tipo) + tag('xTpDesconto', d.descricao) + tag('vDesconto', dec(d.valor)))
              )
              .join('')
        )
      : '';

    return tagGroup(
      'IBSCBS',
      this.ibsCabecalho(ibs) + imovel + bens + condominios + tagGroup('valores', trib)
    );
  }
}
