import {
  AdnConsultaDeps,
  campo,
  codigoServicoParametrizacao,
  dataIso,
  getAdn,
  arquivoXml,
  mensagens,
  MensagemAdn
} from './adn-consulta';

/** Resultado das consultas de parâmetros municipais (Swagger "ADN Parâmetros Municipais"). */
export type ParametroMunicipal<T> = {
  /** 404 do ADN: parâmetro não cadastrado pelo município. */
  readonly encontrado: boolean;
  readonly mensagem?: string;
  readonly dados?: T;
};

export type ConvenioMunicipal = {
  /** 1 ou 2 (TipoConvenio). */
  readonly tipoConvenio?: number;
  /** 1 = sim, 0 = não, -1 = não informado. */
  readonly aderenteAmbienteNacional?: number;
  readonly aderenteEmissorNacional?: number;
  readonly situacaoEmissaoPadraoContribuintesRFB?: number;
  readonly aderenteMAN?: number;
  readonly permiteAproveitametoDeCreditos?: boolean;
};

export type ServicoMunicipal = {
  readonly codigoTributacaoNacional: string;
  readonly codigoTributacaoMunicipal?: string;
  readonly descricao?: string;
  readonly aliquota?: number;
};

function cod(codigoMunicipio: string | number): string {
  const c = String(codigoMunicipio);
  if (!/^\d{7}$/.test(c)) throw new Error('codigoMunicipio deve ser o codigo IBGE de 7 digitos');
  return c;
}

/**
 * Parâmetros municipais do ADN: convênio, alíquotas, serviços, regimes especiais,
 * retenções e benefícios — para preencher a DPS certo antes de emitir.
 */
export class ParametrosMunicipaisUseCase {
  constructor(private readonly deps: AdnConsultaDeps) {}

  private async consultar<T>(caminho: string, chave: string): Promise<ParametroMunicipal<T>> {
    const { status, json } = await getAdn(this.deps, caminho);
    return {
      encontrado: status !== 404,
      mensagem: campo<string>(json, 'mensagem') || undefined,
      dados: campo<T>(json, chave)
    };
  }

  /** Município conveniado? Aderente ao ambiente/emissor nacional? */
  async convenio(codigoMunicipio: string | number): Promise<ParametroMunicipal<ConvenioMunicipal>> {
    return this.consultar<Record<string, unknown>>(`/${cod(codigoMunicipio)}/convenio`, 'parametrosConvenio').then((r): ParametroMunicipal<ConvenioMunicipal> => ({
      ...r,
      dados: r.dados && {
        tipoConvenio: campo<number>(r.dados, 'tipoConvenioDeserializationSetter') ?? campo<number>(r.dados, 'tipoConvenio'),
        aderenteAmbienteNacional: campo<number>(r.dados, 'aderenteAmbienteNacional'),
        aderenteEmissorNacional: campo<number>(r.dados, 'aderenteEmissorNacional'),
        situacaoEmissaoPadraoContribuintesRFB: campo<number>(r.dados, 'situacaoEmissaoPadraoContribuintesRFB'),
        aderenteMAN: campo<number>(r.dados, 'aderenteMAN'),
        permiteAproveitametoDeCreditos: campo<boolean>(r.dados, 'permiteAproveitametoDeCreditos')
      }
    }));
  }

  /**
   * Alíquota do ISSQN do serviço na competência. `codigoServico`: tributação nacional
   * (6 dígitos) + municipal (3) — "010101", "010101000" ou "01.01.01.000".
   */
  async aliquota(codigoMunicipio: string | number, codigoServico: string, competencia: Date | string): Promise<ParametroMunicipal<Record<string, unknown>>> {
    return this.consultar(`/${cod(codigoMunicipio)}/${codigoServicoParametrizacao(codigoServico)}/${dataIso(competencia)}/aliquota`, 'aliquotas');
  }

  async historicoAliquotas(codigoMunicipio: string | number, codigoServico: string): Promise<ParametroMunicipal<Record<string, unknown>>> {
    return this.consultar(`/${cod(codigoMunicipio)}/${codigoServicoParametrizacao(codigoServico)}/historicoaliquotas`, 'aliquotas');
  }

  /** Serviços habilitados no município, com alíquota. */
  async servicos(codigoMunicipio: string | number, competencia: Date | string): Promise<ParametroMunicipal<ServicoMunicipal[]>> {
    return this.consultar(`/${cod(codigoMunicipio)}/${dataIso(competencia)}/servicos`, 'servicos');
  }

  async regimesEspeciais(codigoMunicipio: string | number, codigoServico: string, competencia: Date | string): Promise<ParametroMunicipal<Record<string, unknown>>> {
    return this.consultar(`/${cod(codigoMunicipio)}/${codigoServicoParametrizacao(codigoServico)}/${dataIso(competencia)}/regimes_especiais`, 'regimesEspeciais');
  }

  async retencoes(codigoMunicipio: string | number, competencia: Date | string): Promise<ParametroMunicipal<Record<string, unknown>>> {
    return this.consultar(`/${cod(codigoMunicipio)}/${dataIso(competencia)}/retencoes`, 'retencoes');
  }

  async excecoesRetencao(codigoMunicipio: string | number, competencia: Date | string): Promise<ParametroMunicipal<unknown[]>> {
    return this.consultar(`/${cod(codigoMunicipio)}/${dataIso(competencia)}/retencoes/excecoes`, 'excecoes');
  }

  async beneficio(codigoMunicipio: string | number, numeroBeneficio: string, competencia: Date | string): Promise<ParametroMunicipal<Record<string, unknown>>> {
    return this.consultar(`/${cod(codigoMunicipio)}/${encodeURIComponent(numeroBeneficio)}/${dataIso(competencia)}/beneficio`, 'beneficio');
  }
}

/** Contribuinte no Cadastro Nacional de Contribuintes (CNC). */
export type CadastroCnc = {
  readonly status: string;
  /** XMLs do CNC (schema CNC_v1.00), descomprimidos. */
  readonly cadastros: readonly { readonly nsu?: number; readonly xml: string }[];
  readonly erros: readonly MensagemAdn[];
};

/** Consulta ao Cadastro Nacional de Contribuintes da NFS-e (GET /cad). */
export class ConsultaCncUseCase {
  constructor(private readonly deps: AdnConsultaDeps) {}

  async execute(filtro: { codigoMunicipio?: string | number; inscricaoFederal?: string; indicadorMunicipal?: string }): Promise<CadastroCnc> {
    const q = new URLSearchParams();
    if (filtro.codigoMunicipio !== undefined) q.set('codMunicipio', cod(filtro.codigoMunicipio));
    if (filtro.inscricaoFederal) q.set('inscricaoFederal', filtro.inscricaoFederal.replace(/[^0-9A-Z]/gi, '').toUpperCase());
    if (filtro.indicadorMunicipal) q.set('indicadorMunicipal', filtro.indicadorMunicipal);
    if (![...q.keys()].length) throw new Error('Informe codigoMunicipio, inscricaoFederal ou indicadorMunicipal');
    const { json } = await getAdn(this.deps, `/cad?${q.toString()}`);
    return {
      status: String(campo(json, 'StatusProcessamento') ?? 'NENHUM_DOCUMENTO_LOCALIZADO'),
      cadastros: (campo<unknown[]>(json, 'LoteConsultaCNC') ?? []).map((c) => ({
        nsu: campo<number>(c, 'NSU'),
        xml: arquivoXml(campo(c, 'ArquivoXml'))
      })),
      erros: mensagens(json, 'Erros')
    };
  }
}
