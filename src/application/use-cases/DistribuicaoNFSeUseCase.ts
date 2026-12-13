import { parseCertificateInfo } from '@brasil-fiscal/core';
import {
  AdnConsultaDeps,
  arquivoXml,
  campo,
  dataIso,
  getAdn,
  MensagemAdn,
  mensagens
} from './adn-consulta';

/** Documento distribuído pelo ADN (NFS-e ou evento em que o contribuinte figura). */
export type DocumentoDistribuido = {
  readonly nsu: number;
  readonly chaveAcesso: string;
  /** NFSE, EVENTO, DPS, PEDIDO_REGISTRO_EVENTO, CNC... */
  readonly tipoDocumento: string;
  /** Para eventos: CANCELAMENTO, CONFIRMACAO_TOMADOR... */
  readonly tipoEvento?: string;
  /** XML descomprimido. */
  readonly xml: string;
  readonly dataHoraGeracao?: string;
};

export type DistribuicaoResult = {
  /** DOCUMENTOS_LOCALIZADOS, NENHUM_DOCUMENTO_LOCALIZADO ou REJEICAO. */
  readonly status: string;
  /** InscricaoCertificado, CnpjBase ou Procuracao. */
  readonly tipoConsulta?: string;
  readonly documentos: readonly DocumentoDistribuido[];
  /** Maior NSU recebido (use no próximo pedido); igual ao informado se nada veio. */
  readonly ultimoNsu: number;
  readonly alertas: readonly MensagemAdn[];
  readonly erros: readonly MensagemAdn[];
};

export type DistribuicaoOpcoes = {
  /** CNPJ (14) de outra inscrição: mesmo CNPJ base do certificado ou com procuração. */
  readonly cnpjConsulta?: string;
  /** CPF (11) de outra inscrição, com procuração. */
  readonly cpfConsulta?: string;
  /** false: um documento por vez. Default true (lote). */
  readonly lote?: boolean;
};

function documentos(json: unknown): DocumentoDistribuido[] {
  return (campo<unknown[]>(json, 'LoteDFe') ?? []).map((d) => ({
    nsu: Number(campo(d, 'NSU') ?? 0),
    chaveAcesso: String(campo(d, 'ChaveAcesso') ?? ''),
    tipoDocumento: String(campo(d, 'TipoDocumento') ?? ''),
    tipoEvento: (campo<string>(d, 'TipoEvento') ?? undefined) || undefined,
    xml: arquivoXml(campo(d, 'ArquivoXml')),
    dataHoraGeracao: campo<string>(d, 'DataHoraGeracao')
  }));
}

/**
 * Distribuição de DF-e do ADN para contribuintes (Manual ADN v1.1): NFS-e e eventos
 * em que a empresa é emitente, tomadora ou intermediária, por NSU.
 */
export class DistribuicaoNFSeUseCase {
  constructor(private readonly deps: AdnConsultaDeps) {}

  /** Documentos a partir do NSU informado (exclusive). Comece com 0. */
  async porNsu(nsu: number, opcoes: DistribuicaoOpcoes = {}): Promise<DistribuicaoResult> {
    if (!Number.isInteger(nsu) || nsu < 0) throw new Error('NSU deve ser inteiro >= 0');
    if (opcoes.cnpjConsulta && opcoes.cpfConsulta) {
      throw new Error('Informe cnpjConsulta ou cpfConsulta, nao os dois (E2244)');
    }
    const q = new URLSearchParams();
    // Sem inscrição explícita, consulta a do certificado: o ADN responde REJEICAO sem
    // erro à consulta "do próprio contribuinte" sem parâmetro (visto na produção restrita).
    if (!opcoes.cnpjConsulta && !opcoes.cpfConsulta) {
      const doc = await this.documentoDoCertificado();
      if (doc?.length === 14) q.set('cnpjConsulta', doc);
      else if (doc?.length === 11) q.set('cpfConsulta', doc);
    }
    if (opcoes.cnpjConsulta) q.set('cnpjConsulta', opcoes.cnpjConsulta.replace(/[^0-9A-Z]/gi, '').toUpperCase());
    if (opcoes.cpfConsulta) q.set('cpfConsulta', opcoes.cpfConsulta.replace(/\D/g, ''));
    if (opcoes.lote === false) q.set('lote', 'false');
    const qs = q.toString();
    const { json } = await getAdn(this.deps, `/DFe/${nsu}${qs ? `?${qs}` : ''}`);
    const docs = documentos(json);
    return {
      status: String(campo(json, 'StatusProcessamento') ?? 'NENHUM_DOCUMENTO_LOCALIZADO'),
      tipoConsulta: campo<string>(json, 'TipoConsulta'),
      documentos: docs,
      ultimoNsu: docs.reduce((m, d) => Math.max(m, d.nsu), nsu),
      alertas: mensagens(json, 'Alertas'),
      erros: mensagens(json, 'Erros')
    };
  }

  private async documentoDoCertificado(): Promise<string | undefined> {
    try {
      const cert = await this.deps.certificate.load();
      return parseCertificateInfo(cert.certPem).documento;
    } catch {
      return undefined;
    }
  }

  /** Primeiro NSU gerado para o contribuinte na data (para começar de uma data). */
  async primeiroNsu(data: Date | string): Promise<{ status: string; nsu?: number; erros: readonly MensagemAdn[] }> {
    const { json } = await getAdn(this.deps, `/DFe/PrimeiroNSU/${dataIso(data)}`);
    const n = campo<number>(json, 'PrimeiroNSU');
    return {
      status: String(campo(json, 'StatusProcessamento') ?? ''),
      nsu: n === undefined || n === null ? undefined : Number(n),
      erros: mensagens(json, 'Erros')
    };
  }

  /** Eventos vinculados a uma NFS-e em que o contribuinte figura. */
  async eventos(chaveAcesso: string): Promise<DistribuicaoResult> {
    const chave = chaveAcesso.toUpperCase().replace(/[^0-9A-Z]/g, '');
    const { json } = await getAdn(this.deps, `/NFSe/${chave}/Eventos`);
    const docs = documentos(json);
    return {
      status: String(campo(json, 'StatusProcessamento') ?? 'NENHUM_DOCUMENTO_LOCALIZADO'),
      documentos: docs,
      ultimoNsu: docs.reduce((m, d) => Math.max(m, d.nsu), 0),
      alertas: mensagens(json, 'Alertas'),
      erros: mensagens(json, 'Erros')
    };
  }
}
