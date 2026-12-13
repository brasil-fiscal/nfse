import { DFeError, formatCnpj } from '@brasil-fiscal/core';

/**
 * Dados do DANFSe v2.1 (NT SE/CGNFS-e 008 v1.03) extraídos do XML da NFS-e
 * autorizada. Aceita os leiautes 1.01 e 1.02 (NT 009: chave e CNPJ
 * alfanuméricos, finNFSe/indDest/dest em infDPS, CST/cClassTrib em trib).
 * Valores já formatados para impressão; ausência = '-'.
 */
export type DanfsePessoa = {
  readonly documento: string; // CNPJ/CPF formatado ou NIF
  readonly inscricaoMunicipal: string;
  readonly telefone: string;
  readonly nome: string;
  readonly municipioUf: string;
  readonly ibgeCep: string;
  readonly endereco: string;
  readonly email: string;
};

export type DanfseData = {
  readonly chaveAcesso: string;
  readonly urlConsulta: string;
  /** "Matupá - MT"; vazio quando o item da tributação nacional é 99 (NT 008, cabeçalho). */
  readonly municipioEmissor: string;
  readonly ambienteGerador: string; // ambGer
  readonly tipoAmbiente: string; // tpAmb (1=Produção, 2=Homologação)
  readonly homologacao: boolean;

  readonly numeroNfse: string;
  readonly competencia: string;
  readonly dataEmissaoNfse: string;
  readonly numeroDps: string;
  readonly serieDps: string;
  readonly dataEmissaoDps: string;
  readonly emitenteNfse: string;
  readonly situacao: string;
  readonly finalidade: string;

  readonly prestador: DanfsePessoa;
  readonly simplesNacional: string;
  readonly regimeApuracaoSN: string;
  /** regApIBSCBSSN (NT 009). */
  readonly regimeApuracaoIbsCbsSN: string;
  /** Prestador optante (ou com opção pendente) pelo Simples Nacional: imprime o bloco SIMPLES NACIONAL. */
  readonly optanteSimples: boolean;
  readonly tomador?: DanfsePessoa;
  readonly destinatario?: DanfsePessoa;
  /** indDest = 0: o bloco do destinatário diz que ele é o próprio tomador. */
  readonly destinatarioEhTomador: boolean;
  readonly intermediario?: DanfsePessoa;

  readonly servico: {
    readonly codigoTributacao: string; // "14.01.01 / -"
    readonly codigoNbs: string;
    readonly localPrestacao: string; // "Matupá / MT / BR"
    readonly descricaoTributacao: string; // xTribMun ou xTribNac
    readonly atividadeSimples: string; // cAtvSN
    readonly descricao: string; // xDescServ
  };

  readonly issqn: {
    /** Sem grupo tribMun: o bloco diz "OPERAÇÃO NÃO SUJEITA AO ISSQN". */
    readonly naoSujeito: boolean;
    readonly tipoTributacao: string;
    readonly municipioIncidencia: string;
    readonly regimeEspecial: string;
    readonly tipoImunidade: string;
    readonly suspensao: string;
    readonly processoSuspensao: string;
    readonly beneficioMunicipal: string;
    readonly calculoBM: string;
    readonly totalAjustes: string;
    readonly descontoIncondicionado: string;
    readonly baseCalculo: string;
    readonly aliquota: string;
    readonly retencao: string;
    readonly valor: string;
  };

  readonly federal: {
    readonly irrf: string;
    readonly contribuicaoPrevidenciaria: string;
    readonly contribuicoesSociais: string;
    readonly pis: string;
    readonly cofins: string;
    readonly descricaoContribuicoes: string;
    /** Linha de PIS/COFINS: só para competência até 2026 (NT 008, nota 7). */
    readonly exibirPisCofins: boolean;
  };

  readonly ibsCbs: {
    readonly cstClassTrib: string;
    readonly indicadorOperacao: string;
    /** "Ajustes da Base de Cálculo" no v2.1 (vServ − vBC, sem sinal). */
    readonly exclusoesReducoes: string;
    readonly baseCalculo: string;
    readonly reducaoAliquotas: string; // UF / Mun / CBS
    readonly aliquotasIbs: string;
    readonly aliqEfetivaMun: string;
    readonly valorMun: string;
    readonly aliqEfetivaUf: string;
    readonly valorUf: string;
    readonly totalIbs: string;
    readonly aliquotaCbs: string;
    readonly aliqEfetivaCbs: string;
    readonly totalCbs: string;
  };

  readonly simples: {
    readonly receitaBruta: string; // vReceitaBrutaSN
    readonly aliquotaIbs: string; // gTribSN/pIBSSN
    readonly valorIbs: string;
    readonly aliquotaCbs: string;
    readonly valorCbs: string;
  };

  readonly totais: {
    readonly valorServico: string;
    readonly descontoIncondicionado: string;
    readonly descontoCondicionado: string;
    readonly totalRetencoes: string;
    readonly valorLiquido: string;
    readonly totalIbsCbs: string;
    readonly valorLiquidoComIbsCbs: string;
  };

  /** Itens separados por " | "; xInfComp por último, para ser o que se abrevia. */
  readonly informacoesComplementares: string;
  /** Linha da Lei 12.741/2012: obrigatória e nunca abreviada. */
  readonly totaisTributos: string;
};

const URL_CONSULTA = 'https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=';

/** 50 posições: CNPJ (14) e código aleatório (4) podem ser alfanuméricos no leiaute 1.02. */
const CHAVE_NFSE = /^\d{9}[0-9A-Z]{14}\d{22}[0-9A-Z]{4}\d$/;

const SITUACAO: Record<string, string> = {
  '100': 'NFS-e Gerada',
  '102': 'NFS-e de Decisão Judicial',
  '103': 'NFS-e Avulsa',
  '107': 'NFS-e MEI'
};
const EMITENTE_DPS: Record<string, string> = { '1': 'Prestador', '2': 'Tomador', '3': 'Intermediário' };
const OP_SIMP_NAC: Record<string, string> = {
  '1': 'Não Optante',
  '2': 'Optante - Microempreendedor Individual (MEI)',
  '3': 'Optante - Microempresa ou Empresa de Pequeno Porte (ME/EPP)',
  '4': 'Optante Pendente'
};
const REG_AP_TRIB_SN: Record<string, string> = {
  '1': 'Regime de apuração dos tributos federais e municipal pelo Simples Nacional',
  '2': 'Regime de apuração dos tributos federais pelo Simples Nacional e o ISSQN pela NFS-e conforme respectiva legislação municipal do tributo',
  '3': 'Regime de apuração dos tributos federais e municipal pela NFS-e conforme respectivas legislações federal e municipal de cada tributo'
};
const REG_AP_IBSCBS_SN: Record<string, string> = {
  '1': 'IBS e CBS apurados pelo SN',
  '2': 'CBS apurada pelo SN e IBS apurado pelo regime regular',
  '3': 'IBS e CBS apurados pelo regime regular'
};
const ATIVIDADE_SN: Record<string, string> = {
  '7': 'Prestação de serviços, cessão de direitos, de uso ou de espaço com incidência do ISS, tributados exclusivamente pelo Anexo III',
  '8': 'Prestação de serviços contábeis autorizados a pagar o ISS em valor fixo em guia do Município - Anexo III',
  '9': 'Prestação de serviços - Sujeitos ao Fator "R" - Anexo III ou V',
  '10': 'Prestação de serviços de transporte municipal rodoviário, metroviário, ferroviário e aquaviário de passageiros relacionados no subitem 16.01 da lista anexa à LC 116/2003 - Anexo III',
  '11': 'Locação de bens móveis e operações com serviços, bens imateriais e direitos, inclusive com bens imóveis, sem incidência de ISS - Anexo III',
  '12': 'Prestação de serviços da área da construção civil relacionados nos subitens 7.02 e 7.05 da lista anexa à LC 116/2003 - Anexo III',
  '13': 'Prestação de serviços da área da construção civil relacionados nos subitens 7.02 e 7.05 da lista anexa à LC 116/2003 - Anexo IV',
  '14': 'Prestação de serviços - Anexo IV',
  '90': 'Operações não tributadas'
};
const TRIB_ISSQN: Record<string, string> = {
  '1': 'Operação Tributável',
  '2': 'Imunidade',
  '3': 'Exportação de Serviço',
  '4': 'Não Incidência'
};
const RET_ISSQN: Record<string, string> = {
  '1': 'Não Retido',
  '2': 'Retido pelo Tomador',
  '3': 'Retido pelo Intermediário'
};
const REG_ESP_TRIB: Record<string, string> = {
  '0': 'Nenhum',
  '1': 'Ato Cooperado (Cooperativa)',
  '2': 'Estimativa',
  '3': 'Microempresa Municipal',
  '4': 'Notário ou Registrador',
  '5': 'Profissional Autônomo',
  '6': 'Sociedade de Profissionais',
  '9': 'Outros'
};
const TIPO_IMUNIDADE: Record<string, string> = {
  '0': 'Imunidade (tipo não informado na nota de origem)',
  '1': 'Patrimônio, renda ou serviços, uns dos outros (CF88, Art 150, VI, a)',
  '2': 'Templos de qualquer culto (CF88, Art 150, VI, b)',
  '3': 'Patrimônio, renda ou serviços dos partidos políticos, inclusive suas fundações, das entidades sindicais dos trabalhadores, das instituições de educação e de assistência social, sem fins lucrativos (CF88, Art 150, VI, c)',
  '4': 'Livros, jornais, periódicos e o papel destinado a sua impressão (CF88, Art 150, VI, d)',
  '5': 'Fonogramas e videofonogramas musicais produzidos no Brasil (CF88, Art 150, VI, e)'
};
const SUSPENSAO: Record<string, string> = {
  '1': 'Exigibilidade Suspensa por Decisão Judicial',
  '2': 'Exigibilidade Suspensa por Processo Administrativo'
};
const BENEFICIO_MUNICIPAL: Record<string, string> = {
  '1': 'Isenção',
  '2': 'Redução da BC em %',
  '3': 'Redução da BC em R$',
  '4': 'Alíquota Diferenciada'
};
const RET_PIS_COFINS: Record<string, string> = {
  '0': 'PIS/COFINS/CSLL Não Retidos',
  '1': 'PIS/COFINS Retidos',
  '2': 'PIS/COFINS Não Retidos',
  '3': 'PIS/COFINS/CSLL Retidos',
  '4': 'PIS/COFINS Retidos, CSLL Não Retido',
  '5': 'PIS Retido, COFINS/CSLL Não Retido',
  '6': 'COFINS Retido, PIS/CSLL Não Retido',
  '7': 'PIS Não Retido, COFINS/CSLL Retidos',
  '8': 'PIS/COFINS Não Retidos, CSLL Retido',
  '9': 'COFINS Não Retido, PIS/CSLL Retidos'
};
const FIN_NFSE: Record<string, string> = { '0': 'NFS-e regular', '1': 'NFS-e de crédito', '2': 'NFS-e de débito' };

/** UF pelos 2 primeiros dígitos do código IBGE do município. */
const UF_IBGE: Record<string, string> = {
  '11': 'RO', '12': 'AC', '13': 'AM', '14': 'RR', '15': 'PA', '16': 'AP', '17': 'TO',
  '21': 'MA', '22': 'PI', '23': 'CE', '24': 'RN', '25': 'PB', '26': 'PE', '27': 'AL', '28': 'SE', '29': 'BA',
  '31': 'MG', '32': 'ES', '33': 'RJ', '35': 'SP',
  '41': 'PR', '42': 'SC', '43': 'RS',
  '50': 'MS', '51': 'MT', '52': 'GO', '53': 'DF'
};

// ── helpers de XML (regex: o XML vem do ADN, sem prefixo de namespace) ──

function unescapeXml(v: string): string {
  return v
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** Conteúdo de <tag>…</tag> (só nome exato: <end> não casa <endNac>). */
function tag(xml: string, name: string): string | undefined {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([^<]*)</${name}>`));
  return m ? unescapeXml(m[1]).trim() || undefined : undefined;
}

/** Bloco <tag …>…</tag> (primeira ocorrência, com o próprio elemento). */
function block(xml: string, name: string): string {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>[\\s\\S]*?</${name}>`));
  return m ? m[0] : '';
}

function attr(xml: string, name: string, attribute: string): string | undefined {
  const m = xml.match(new RegExp(`<${name}\\s[^>]*${attribute}="([^"]+)"`));
  return m?.[1];
}

// ── formatação ──

const dash = (v?: string) => (v && v.trim() ? v : '-');
const desc = (dominio: Record<string, string>, v?: string) => dash(v == null ? undefined : dominio[String(Number(v))] ?? dominio[v]);

function money(v?: string): string {
  if (v == null || v === '') return '-';
  const n = Number(v);
  if (!Number.isFinite(n)) return '-';
  return 'R$ ' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function percent(v?: string): string {
  if (v == null || v === '') return '-';
  const n = Number(v);
  if (!Number.isFinite(n)) return '-';
  return n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' %';
}

/** "2026-11-03T14:27:18-03:00" → "03/11/2026 14:27:18" (no fuso em que veio). */
function dateTime(v?: string): string {
  const m = v?.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2}:\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}` : '-';
}

function date(v?: string): string {
  const m = v?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '-';
}

function documento(xml: string): string {
  const cnpj = tag(xml, 'CNPJ');
  if (cnpj) return formatCnpj(cnpj); // numérico ou alfanumérico (NT 009)
  const cpf = tag(xml, 'CPF');
  if (cpf) return cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  return dash(tag(xml, 'NIF'));
}

const cep = (v?: string) => (v ? v.replace(/^(\d{2})(\d{3})(\d{3})$/, '$1.$2-$3') : undefined);
const ufDe = (cMun?: string) => (cMun ? UF_IBGE[cMun.slice(0, 2)] : undefined);
const joinDash = (...parts: (string | undefined)[]) => parts.map(dash).join(' / ');
const joinNonEmpty = (sep: string, ...parts: (string | undefined)[]) => parts.filter(Boolean).join(sep);

/** "140101" → "14.01.01" */
const codTribNac = (v?: string) => (v ? v.replace(/^(\d{2})(\d{2})(\d{2})$/, '$1.$2.$3') : undefined);
/** "115013000" → "1.1501.30.00" */
const codNbs = (v?: string) => (v ? v.replace(/^(\d)(\d{4})(\d{2})(\d{2})$/, '$1.$2.$3.$4') : undefined);

function pessoa(xml: string, municipio: (cMun?: string) => string | undefined): DanfsePessoa {
  const end = block(xml, 'end');
  const endNac = block(end, 'endNac');
  const endExt = block(end, 'endExt');
  const cMun = tag(endNac, 'cMun');
  const logradouro = joinNonEmpty(', ', tag(end, 'xLgr'), tag(end, 'nro'), tag(end, 'xCpl'), tag(end, 'xBairro'));
  let municipioUf = municipio(cMun) ?? '-';
  let ibgeCep = cMun || tag(endNac, 'CEP') ? joinDash(cMun, cep(tag(endNac, 'CEP'))) : '-';
  if (endExt) {
    municipioUf = joinDash(tag(endExt, 'xCidade'), tag(endExt, 'cPais'));
    ibgeCep = joinDash(undefined, tag(endExt, 'cEndPost'));
  }
  return {
    documento: documento(xml),
    inscricaoMunicipal: dash(tag(xml, 'IM')),
    telefone: dash(tag(xml, 'fone')),
    nome: dash(tag(xml, 'xNome')),
    municipioUf,
    ibgeCep,
    endereco: dash(logradouro),
    email: dash(tag(xml, 'email'))
  };
}

const num = (v?: string) => (v == null || v === '' ? 0 : Number(v) || 0);
const sum = (...v: (string | undefined)[]) => {
  const nums = v.filter((x): x is string => x != null && x !== '').map(Number);
  return nums.length ? String(nums.reduce((a, b) => a + b, 0)) : undefined;
};

export function parseNFSeXml(xml: string): DanfseData {
  const infNFSe = block(xml, 'infNFSe');
  if (!infNFSe) throw new DFeError('XML inválido: elemento <infNFSe> não encontrado');

  const chaveAcesso = (attr(xml, 'infNFSe', 'Id') ?? '').replace(/^NFS/, '');
  if (!CHAVE_NFSE.test(chaveAcesso)) {
    throw new DFeError('XML inválido: chave de acesso não encontrada em infNFSe[@Id]');
  }

  // A DPS assinada vem embutida: separa para não confundir <valores>/<IBSCBS> das duas.
  const dps = block(infNFSe, 'DPS');
  const nfse = dps ? infNFSe.replace(dps, '') : infNFSe;
  const infDPS = block(dps, 'infDPS');

  const emit = block(nfse, 'emit');
  const enderEmit = block(emit, 'enderNac');
  const valNfse = block(nfse, 'valores');
  const ibsNfse = block(nfse, 'IBSCBS');

  const prest = block(infDPS, 'prest');
  const regTrib = block(prest, 'regTrib');
  const toma = block(infDPS, 'toma');
  const interm = block(infDPS, 'interm');
  const serv = block(infDPS, 'serv');
  const cServ = block(serv, 'cServ');
  const infoCompl = block(serv, 'infoCompl');
  const valDps = block(infDPS, 'valores');
  const tribMun = block(valDps, 'tribMun');
  const exigSusp = block(tribMun, 'exigSusp');
  const bm = block(tribMun, 'BM');
  const tribFed = block(valDps, 'tribFed');
  const piscofins = block(tribFed, 'piscofins');
  const totTrib = block(valDps, 'totTrib');
  const vAjusteBC = block(valDps, 'vAjusteBC');
  const ibsDps = block(infDPS, 'IBSCBS');
  // 1.01: dest/indDest/finNFSe dentro de IBSCBS; 1.02: direto em infDPS. Buscar em infDPS cobre os dois.
  const dest = block(infDPS, 'dest');
  // 1.01: trib/gIBSCBS/CST; 1.02: trib/CST.
  const tribIbs = block(block(ibsDps, 'valores'), 'trib');

  const ufEmit = tag(enderEmit, 'UF');
  const cMunEmit = tag(enderEmit, 'cMun');
  const xLocEmi = tag(nfse, 'xLocEmi');
  // O XML só traz nome de município para emissão, prestação e incidência; os demais saem pelo código.
  const nomes = new Map<string, string>();
  const cLocEmi = tag(infDPS, 'cLocEmi');
  if (cLocEmi && xLocEmi) nomes.set(cLocEmi, xLocEmi);
  const locPrest = block(serv, 'locPrest');
  const cLocPrest = tag(locPrest, 'cLocPrestacao');
  const xLocPrest = tag(nfse, 'xLocPrestacao');
  if (cLocPrest && xLocPrest) nomes.set(cLocPrest, xLocPrest);
  const cLocIncid = tag(nfse, 'cLocIncid');
  const xLocIncid = tag(nfse, 'xLocIncid');
  if (cLocIncid && xLocIncid) nomes.set(cLocIncid, xLocIncid);
  const cLocIbs = tag(ibsNfse, 'cLocalidadeIncid');
  const xLocIbs = tag(ibsNfse, 'xLocalidadeIncid');
  if (cLocIbs && xLocIbs) nomes.set(cLocIbs, xLocIbs);
  const municipio = (cMun?: string) => {
    if (!cMun) return undefined;
    const nome = nomes.get(cMun);
    return nome ? `${nome} / ${dash(ufDe(cMun))}` : undefined;
  };

  const tpAmb = tag(infDPS, 'tpAmb') ?? '1';
  const cTribNac = tag(cServ, 'cTribNac');
  const opSimpNac = tag(regTrib, 'opSimpNac');
  const dCompet = tag(infDPS, 'dCompet');

  const vIBSUF = tag(block(ibsNfse, 'gIBSUFTot'), 'vIBSUF');
  const vIBSMun = tag(block(ibsNfse, 'gIBSMunTot'), 'vIBSMun');
  const vIBSTot = tag(block(ibsNfse, 'gIBS'), 'vIBSTot');
  const vCBS = tag(block(ibsNfse, 'gCBS'), 'vCBS');
  const valIbs = block(ibsNfse, 'valores');
  const ibsUf = block(valIbs, 'uf');
  const ibsMun = block(valIbs, 'mun');
  const cbsFed = block(valIbs, 'fed');
  const gTribSN = block(ibsNfse, 'gTribSN');
  const vServ = tag(block(valDps, 'vServPrest'), 'vServ');
  const vDescIncond = tag(valDps, 'vDescIncond');
  const vBCIbs = tag(valIbs, 'vBC');

  // PIS/COFINS retidos (tpRetPisCofins = 1): somam às contribuições retidas e zeram o débito próprio.
  const tpRetPisCofins = tag(piscofins, 'tpRetPisCofins');
  const pisCofinsRetido = tpRetPisCofins === '1';
  const vPis = tag(piscofins, 'vPis');
  const vCofins = tag(piscofins, 'vCofins');
  const vRetCSLL = tag(tribFed, 'vRetCSLL');

  // Ajustes da BC do ISSQN: 1.02 vAjusteBC/vCalcAjusteBCISSQN; 1.01 vDedRed/vCalcDR.
  const totalAjustes = tag(valNfse, 'vCalcAjusteBCISSQN') ?? tag(vAjusteBC, 'vAjusteBCISSQN') ?? tag(valNfse, 'vCalcDR');

  return {
    chaveAcesso,
    urlConsulta: URL_CONSULTA + chaveAcesso,
    municipioEmissor: cTribNac?.startsWith('99') ? '' : `${dash(xLocEmi)} - ${dash(ufEmit)}`,
    ambienteGerador: dash(tag(nfse, 'ambGer')),
    tipoAmbiente: tpAmb,
    homologacao: tpAmb === '2',

    numeroNfse: dash(tag(nfse, 'nNFSe')),
    competencia: date(dCompet),
    dataEmissaoNfse: dateTime(tag(nfse, 'dhProc')),
    numeroDps: dash(tag(infDPS, 'nDPS')),
    serieDps: dash(tag(infDPS, 'serie')?.replace(/^0+(?=\d)/, '')),
    dataEmissaoDps: dateTime(tag(infDPS, 'dhEmi')),
    emitenteNfse: desc(EMITENTE_DPS, tag(infDPS, 'tpEmit')),
    situacao: desc(SITUACAO, tag(nfse, 'cStat')),
    finalidade: desc(FIN_NFSE, tag(infDPS, 'finNFSe')),

    prestador: {
      documento: documento(emit),
      inscricaoMunicipal: dash(tag(emit, 'IM')),
      telefone: dash(tag(emit, 'fone')),
      nome: dash(tag(emit, 'xNome')),
      municipioUf: joinDash(cMunEmit ? (nomes.get(cMunEmit) ?? undefined) : undefined, ufEmit),
      ibgeCep: joinDash(cMunEmit, cep(tag(enderEmit, 'CEP'))),
      endereco: dash(joinNonEmpty(', ', tag(enderEmit, 'xLgr'), tag(enderEmit, 'nro'), tag(enderEmit, 'xCpl'), tag(enderEmit, 'xBairro'))),
      email: dash(tag(emit, 'email'))
    },
    simplesNacional: desc(OP_SIMP_NAC, opSimpNac),
    regimeApuracaoSN: desc(REG_AP_TRIB_SN, tag(regTrib, 'regApTribSN')),
    regimeApuracaoIbsCbsSN: desc(REG_AP_IBSCBS_SN, tag(regTrib, 'regApIBSCBSSN')),
    optanteSimples: opSimpNac !== undefined && opSimpNac !== '1',
    tomador: toma ? pessoa(toma, municipio) : undefined,
    destinatario: dest ? pessoa(dest, municipio) : undefined,
    destinatarioEhTomador: !dest && tag(infDPS, 'indDest') === '0',
    intermediario: interm ? pessoa(interm, municipio) : undefined,

    servico: {
      codigoTributacao: joinDash(codTribNac(cTribNac), tag(cServ, 'cTribMun')),
      codigoNbs: dash(codNbs(tag(cServ, 'cNBS'))),
      localPrestacao: cLocPrest
        ? joinDash(xLocPrest, ufDe(cLocPrest), 'BR')
        : joinDash(undefined, undefined, tag(locPrest, 'cPaisPrestacao')),
      descricaoTributacao: dash(tag(nfse, 'xTribMun') ?? tag(nfse, 'xTribNac')),
      atividadeSimples: desc(ATIVIDADE_SN, tag(cServ, 'cAtvSN')),
      descricao: dash(tag(cServ, 'xDescServ'))
    },

    issqn: {
      naoSujeito: !tribMun,
      tipoTributacao: desc(TRIB_ISSQN, tag(tribMun, 'tribISSQN')),
      municipioIncidencia: cLocIncid
        ? joinDash(xLocIncid, ufDe(cLocIncid), 'BR')
        : tag(tribMun, 'cPaisResult')
          ? joinDash(undefined, undefined, tag(tribMun, 'cPaisResult'))
          : '-',
      regimeEspecial: desc(REG_ESP_TRIB, tag(regTrib, 'regEspTrib')),
      tipoImunidade: desc(TIPO_IMUNIDADE, tag(tribMun, 'tpImunidade')),
      suspensao: desc(SUSPENSAO, tag(exigSusp, 'tpSusp')),
      processoSuspensao: dash(tag(exigSusp, 'nProcesso')),
      beneficioMunicipal: desc(BENEFICIO_MUNICIPAL, tag(valNfse, 'tpBM')),
      calculoBM: money(tag(valNfse, 'vCalcBM') ?? tag(bm, 'vRedBCBM')),
      totalAjustes: money(totalAjustes),
      descontoIncondicionado: money(vDescIncond),
      baseCalculo: money(tag(valNfse, 'vBC')),
      aliquota: percent(tag(valNfse, 'pAliqAplic')),
      retencao: desc(RET_ISSQN, tag(tribMun, 'tpRetISSQN')),
      valor: money(tag(valNfse, 'vISSQN'))
    },

    federal: {
      irrf: money(tag(tribFed, 'vRetIRRF')),
      contribuicaoPrevidenciaria: money(tag(tribFed, 'vRetCP')),
      contribuicoesSociais: money(pisCofinsRetido ? sum(vRetCSLL, vPis, vCofins) : vRetCSLL),
      pis: pisCofinsRetido ? money('0') : money(vPis),
      cofins: pisCofinsRetido ? money('0') : money(vCofins),
      descricaoContribuicoes: desc(RET_PIS_COFINS, tpRetPisCofins),
      exibirPisCofins: !dCompet || dCompet.slice(0, 4) <= '2026'
    },

    ibsCbs: {
      cstClassTrib: joinDash(tag(tribIbs, 'CST'), tag(tribIbs, 'cClassTrib')),
      indicadorOperacao: joinDash(tag(ibsDps, 'cIndOp'), cLocIbs, xLocIbs, ufDe(cLocIbs)),
      exclusoesReducoes: vServ && vBCIbs ? money(String(Math.abs(num(vServ) - num(vBCIbs)))) : '-',
      baseCalculo: money(vBCIbs),
      reducaoAliquotas: [tag(ibsUf, 'pRedAliqUF'), tag(ibsMun, 'pRedAliqMun'), tag(cbsFed, 'pRedAliqCBS')]
        .map(percent)
        .join(' / '),
      aliquotasIbs: [tag(ibsUf, 'pIBSUF'), tag(ibsMun, 'pIBSMun')].map(percent).join(' / '),
      aliqEfetivaMun: percent(tag(ibsMun, 'pAliqEfetMun')),
      valorMun: money(vIBSMun),
      aliqEfetivaUf: percent(tag(ibsUf, 'pAliqEfetUF')),
      valorUf: money(vIBSUF),
      totalIbs: money(vIBSTot),
      aliquotaCbs: percent(tag(cbsFed, 'pCBS')),
      aliqEfetivaCbs: percent(tag(cbsFed, 'pAliqEfetCBS')),
      totalCbs: money(vCBS)
    },

    simples: {
      receitaBruta: money(tag(valIbs, 'vReceitaBrutaSN')),
      aliquotaIbs: percent(tag(gTribSN, 'pIBSSN')),
      valorIbs: money(tag(gTribSN, 'vIBSSN')),
      aliquotaCbs: percent(tag(gTribSN, 'pCBSSN')),
      valorCbs: money(tag(gTribSN, 'vCBSSN'))
    },

    totais: {
      valorServico: money(vServ),
      descontoIncondicionado: money(vDescIncond),
      descontoCondicionado: money(tag(valDps, 'vDescCond')),
      totalRetencoes: money(tag(valNfse, 'vTotalRet')),
      valorLiquido: money(tag(valNfse, 'vLiq')),
      totalIbsCbs: money(sum(vIBSTot, vCBS)),
      valorLiquidoComIbsCbs: money(tag(block(ibsNfse, 'totCIBS'), 'vTotNF'))
    },

    informacoesComplementares: informacoesComplementares(infDPS, serv, ibsDps, infoCompl, nfse),
    totaisTributos: totaisAproximados(totTrib)
  };
}

/** Bloco "Informações Complementares" (NT 008, notas 8 a 11), na ordem do modelo. */
function informacoesComplementares(infDPS: string, serv: string, ibsDps: string, infoCompl: string, nfse: string): string {
  const itens: string[] = [];
  const add = (rotulo: string, v?: string) => {
    if (v) itens.push(`${rotulo}: ${v}`);
  };
  add('NFS-e Subst.', tag(block(infDPS, 'subst'), 'chSubstda'));
  add('Doc. Ref.', tag(infoCompl, 'docRef'));

  const obra = block(serv, 'obra');
  add('Inf. Obra - Cód. Obra', tag(obra, 'cObra'));
  add('Inf. Obra - CIB', tag(obra, 'cCIB'));
  add('Inf. Obra - CEP', tag(obra, 'CEP'));
  add('Inf. Obra - CEP Ext.', tag(obra, 'cEndPost'));
  add('Insc. Imob.', tag(obra, 'inscImobFisc'));

  const imovel = block(ibsDps, 'imovel');
  add('Inf. Imóvel - CIB', tag(imovel, 'cCIB'));
  add('Inf. Imóvel - CEP', tag(imovel, 'CEP'));
  add('Insc. Imob.', tag(imovel, 'inscImobFisc'));

  add('Cod. Evt.', tag(block(serv, 'atvEvento'), 'idAtvEvt'));
  add('Doc. Tec.', tag(infoCompl, 'idDocTec'));
  add('Núm. Ped.', tag(infoCompl, 'xPed'));
  const itensPed = [...block(infoCompl, 'gItemPed').matchAll(/<xItemPed>([^<]*)<\/xItemPed>/g)].map((m) => unescapeXml(m[1]).trim());
  add('Item Ped.', itensPed.filter(Boolean).join(', ') || undefined);
  add('Inf. A. T. Mun.', tag(nfse, 'xOutInf'));
  // xInfComp por último: é o único campo que a NT 008 manda abreviar.
  const xInfComp = tag(infoCompl, 'xInfComp');
  if (xInfComp) itens.push(xInfComp);
  return itens.join(' | ');
}

/** Linha da Lei 12.741/2012 a partir do grupo totTrib da DPS (NT 008, nota 12). */
function totaisAproximados(totTrib: string): string {
  const prefixo = 'Totais Aproximados dos Tributos cfe. Lei nº 12.741/2012:';
  const vTot = block(totTrib, 'vTotTrib');
  if (vTot) {
    return `${prefixo} Federais: ${money(tag(vTot, 'vTotTribFed'))}; Estaduais: ${money(tag(vTot, 'vTotTribEst'))}; Municipais: ${money(tag(vTot, 'vTotTribMun'))}`;
  }
  const pTot = block(totTrib, 'pTotTrib');
  if (pTot) {
    return `${prefixo} Federais: ${percent(tag(pTot, 'pTotTribFed'))}; Estaduais: ${percent(tag(pTot, 'pTotTribEst'))}; Municipais: ${percent(tag(pTot, 'pTotTribMun'))}`;
  }
  const pSN = tag(totTrib, 'pTotTribSN');
  if (pSN) return `${prefixo} Alíquota no Simples Nacional: ${percent(pSN)}`;
  return `${prefixo} Federais: -; Estaduais: -; Municipais: -`;
}
