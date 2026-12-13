import { A1CertificateProvider, DFeError } from '@brasil-fiscal/core';
import type { CertificateProvider, XmlSigner } from '@brasil-fiscal/core';
import { NFSeXmlBuilder } from '../contracts/NFSeXmlBuilder';
import { NFSeTransport } from '../contracts/NFSeTransport';
import { DefaultNFSeXmlBuilder } from '../infra/xml/NFSeXmlBuilder';
import { NFSeXmlSigner } from '../infra/xml/NFSeXmlSigner';
import { NFSeHttpTransport } from '../infra/http/NFSeHttpTransport';
import { EmitirNFSeUseCase } from '../application/use-cases/EmitirNFSeUseCase';
import { ConsultarNFSeUseCase } from '../application/use-cases/ConsultarNFSeUseCase';
import { ConsultarDpsUseCase } from '../application/use-cases/ConsultarDpsUseCase';
import { ConsultarEventosUseCase } from '../application/use-cases/ConsultarEventosUseCase';
import {
  CancelarNFSeUseCase,
  RegistrarEventoNFSeUseCase
} from '../application/use-cases/CancelarNFSeUseCase';
import {
  DistribuicaoNFSeUseCase,
  DistribuicaoOpcoes,
  DistribuicaoResult
} from '../application/use-cases/DistribuicaoNFSeUseCase';
import {
  ParametrosMunicipaisUseCase,
  ConsultaCncUseCase,
  CadastroCnc
} from '../application/use-cases/ParametrosMunicipaisUseCase';
import type { MensagemAdn } from '../application/use-cases/adn-consulta';
import { EventoNFSeBuilder } from '../infra/xml/EventoNFSeBuilder';
import { GerarDanfseUseCase } from '../application/use-cases/GerarDanfseUseCase';
import type { DanfseOptions } from '../infra/danfse/DanfseGenerator';
import { CancelamentoEventoBuilder } from '../infra/xml/CancelamentoEventoBuilder';
import {
  getAdnBaseUrl,
  getAdnServicoUrl,
  NFSeEnvironment,
  LeiauteNFSe
} from '../shared/constants/adn-urls';
import { DPSProps, SubstituicaoDPS } from '../domain/dps';
import {
  AnaliseFiscalCancelamentoInput,
  CancelamentoInput,
  ConfirmacaoInput,
  EventoBaseInput,
  RejeicaoInput
} from '../domain/evento';
import {
  EmitirResult,
  ConsultarResult,
  CancelarResult,
  ConsultaDpsResult,
  ConsultaEventosResult
} from './types';

export type NFSeAmbiente = NFSeEnvironment; // 'homologacao' | 'producao'

export type NFSeCoreConfig = {
  readonly pfx: Buffer;
  readonly senha: string;
  readonly ambiente: NFSeAmbiente;
  readonly codigoMunicipio: string;
  /**
   * Leiaute da DPS/NFS-e. Default: '1.01' em produção e '1.02' em homologação (a
   * produção restrita só aceita o 1.02). Use '1.02' (NT 009) para CNPJ alfanumérico;
   * em produção ele vai para a base /v2 da Sefin Nacional.
   */
  readonly leiaute?: LeiauteNFSe;
  readonly xmlBuilder?: NFSeXmlBuilder;
  readonly xmlSigner?: XmlSigner;
  readonly transport?: NFSeTransport;
  readonly certificate?: CertificateProvider;
};

export class NFSeCore {
  private readonly certificate: CertificateProvider;
  private readonly xmlBuilder: NFSeXmlBuilder;
  private readonly xmlSigner: XmlSigner;
  private readonly transport: NFSeTransport;
  private readonly ambiente: NFSeAmbiente;
  private readonly codigoMunicipio: string;
  private readonly leiaute: LeiauteNFSe;
  private readonly baseUrl: string;

  private constructor(config: NFSeCoreConfig) {
    // A produção restrita (homologação) tem um endpoint só e já valida contra o
    // leiaute 1.02: DPS e eventos 1.00/1.01 voltam E1235 (verificado em 12/2026).
    this.leiaute = config.leiaute ?? (config.ambiente === 'homologacao' ? '1.02' : '1.01');
    this.certificate = config.certificate ?? new A1CertificateProvider(config.pfx, config.senha);
    this.xmlBuilder = config.xmlBuilder ?? new DefaultNFSeXmlBuilder({ leiaute: this.leiaute });
    this.xmlSigner = config.xmlSigner ?? new NFSeXmlSigner();
    this.transport = config.transport ?? new NFSeHttpTransport();
    this.ambiente = config.ambiente;
    this.codigoMunicipio = config.codigoMunicipio;
    this.baseUrl = getAdnBaseUrl(this.ambiente, this.leiaute);
  }

  static create(config: NFSeCoreConfig): NFSeCore {
    return new NFSeCore(config);
  }

  /**
   * Emite uma NFS-e: monta a DPS, assina (SHA-256), comprime e envia ao ADN,
   * retornando a NFS-e autorizada.
   */
  async emitir(dps: DPSProps): Promise<EmitirResult> {
    const dpsComDefaults: DPSProps = {
      ...dps,
      ambiente: dps.ambiente ?? (this.ambiente === 'producao' ? 1 : 2),
      codigoMunicipioEmissor: dps.codigoMunicipioEmissor ?? this.codigoMunicipio
    };

    const useCase = new EmitirNFSeUseCase({
      builder: this.xmlBuilder,
      signer: this.xmlSigner,
      certificate: this.certificate,
      transport: this.transport,
      baseUrl: this.baseUrl
    });

    return useCase.execute(dpsComDefaults);
  }

  /**
   * Substitui uma NFS-e: emite uma nova DPS com o grupo `subst` (chSubstda)
   * referenciando a nota substituída. Ao processar, o ADN cancela a original.
   * Retorna o `EmitirResult` da nota substituta.
   */
  async substituir(dps: DPSProps, substituicao: SubstituicaoDPS): Promise<EmitirResult> {
    return this.emitir({ ...dps, substituicao });
  }

  /**
   * Consulta uma NFS-e no ADN pela chave de acesso (50 posições).
   * Retorna `encontrada: false` quando o ADN responde 404.
   */
  async consultar(chaveAcesso: string): Promise<ConsultarResult> {
    const useCase = new ConsultarNFSeUseCase({
      certificate: this.certificate,
      transport: this.transport,
      baseUrl: this.baseUrl
    });

    return useCase.execute(chaveAcesso);
  }

  /**
   * Consulta, pelo Id da DPS, a chave da NFS-e gerada (GET /dps/{id}).
   * Retorna `encontrada: false` quando o ADN responde 404.
   */
  async consultarPorDps(idDps: string): Promise<ConsultaDpsResult> {
    const useCase = new ConsultarDpsUseCase({
      certificate: this.certificate,
      transport: this.transport,
      baseUrl: this.baseUrl
    });

    return useCase.execute(idDps);
  }

  /**
   * Lista os eventos vinculados a uma NFS-e (GET /nfse/{chave}/eventos).
   */
  async consultarEventos(chaveAcesso: string): Promise<ConsultaEventosResult> {
    const useCase = new ConsultarEventosUseCase({
      certificate: this.certificate,
      transport: this.transport,
      baseUrl: this.baseUrl
    });

    return useCase.execute(chaveAcesso);
  }

  /**
   * Cancela uma NFS-e registrando o evento de cancelamento (e101101) no ADN.
   * `input.ambiente` (tpAmb) é preenchido a partir do ambiente do NFSeCore quando omitido.
   */
  async cancelar(input: CancelamentoInput): Promise<CancelarResult> {
    const inputComDefaults: CancelamentoInput = {
      ...input,
      ambiente: input.ambiente ?? (this.ambiente === 'producao' ? 1 : 2)
    };

    const useCase = new CancelarNFSeUseCase({
      builder: new CancelamentoEventoBuilder(this.leiauteEventos),
      signer: new NFSeXmlSigner('infPedReg', 'pedRegEvento'),
      certificate: this.certificate,
      transport: this.transport,
      baseUrl: this.baseUrl
    });

    return useCase.execute(inputComDefaults);
  }

  /**
   * Leiaute do pedRegEvento: o da DPS em produção; 1.02 na produção restrita, que
   * recusa versao 1.00/1.01 (E1235) qualquer que seja o leiaute da nota.
   */
  private get leiauteEventos(): LeiauteNFSe {
    return this.ambiente === 'homologacao' ? '1.02' : this.leiaute;
  }

  private comAmbiente<T extends EventoBaseInput>(input: T): T {
    return { ...input, ambiente: input.ambiente ?? (this.ambiente === 'producao' ? 1 : 2) };
  }

  private registrar(chaveAcesso: string, xml: string): Promise<CancelarResult> {
    return new RegistrarEventoNFSeUseCase({
      signer: new NFSeXmlSigner('infPedReg', 'pedRegEvento'),
      certificate: this.certificate,
      transport: this.transport,
      baseUrl: this.baseUrl
    }).execute(chaveAcesso, xml);
  }

  /** e101103 — pede ao fisco a análise de um cancelamento fora do prazo/permitido. */
  async solicitarAnaliseCancelamento(input: AnaliseFiscalCancelamentoInput): Promise<CancelarResult> {
    const i = this.comAmbiente(input);
    return this.registrar(i.chaveAcesso, new EventoNFSeBuilder(this.leiauteEventos).analiseFiscalCancelamento(i));
  }

  /** e202201 / e203202 / e204203 — confirmação pelo prestador, tomador ou intermediário. */
  async confirmar(input: ConfirmacaoInput): Promise<CancelarResult> {
    const i = this.comAmbiente(input);
    return this.registrar(i.chaveAcesso, new EventoNFSeBuilder(this.leiauteEventos).confirmacao(i));
  }

  /** e202205 / e203206 / e204207 — rejeição pelo prestador, tomador ou intermediário. */
  async rejeitar(input: RejeicaoInput): Promise<CancelarResult> {
    const i = this.comAmbiente(input);
    return this.registrar(i.chaveAcesso, new EventoNFSeBuilder(this.leiauteEventos).rejeicao(i));
  }

  private adn(servico: 'contribuintes' | 'parametrizacao' | 'cnc/consulta'): {
    certificate: CertificateProvider;
    transport: NFSeTransport;
    baseUrl: string;
  } {
    return { certificate: this.certificate, transport: this.transport, baseUrl: getAdnServicoUrl(this.ambiente, servico) };
  }

  /**
   * Distribuição do ADN: NFS-e e eventos em que a empresa é emitente, tomadora ou
   * intermediária, a partir do NSU (exclusive). Guarde `ultimoNsu` para a próxima.
   */
  async distribuicaoPorNsu(nsu: number, opcoes?: DistribuicaoOpcoes): Promise<DistribuicaoResult> {
    return new DistribuicaoNFSeUseCase(this.adn('contribuintes')).porNsu(nsu, opcoes);
  }

  /** Primeiro NSU gerado para a empresa na data (yyyy-MM-dd). */
  async primeiroNsu(data: Date | string): Promise<{ status: string; nsu?: number; erros: readonly MensagemAdn[] }> {
    return new DistribuicaoNFSeUseCase(this.adn('contribuintes')).primeiroNsu(data);
  }

  /** Eventos de uma NFS-e pela distribuição do ADN (vale também para tomador/intermediário). */
  async distribuicaoEventos(chaveAcesso: string): Promise<DistribuicaoResult> {
    return new DistribuicaoNFSeUseCase(this.adn('contribuintes')).eventos(chaveAcesso);
  }

  /** Parâmetros municipais: convênio, alíquotas, serviços, regimes especiais, retenções, benefícios. */
  get parametrosMunicipais(): ParametrosMunicipaisUseCase {
    return new ParametrosMunicipaisUseCase(this.adn('parametrizacao'));
  }

  /** Cadastro Nacional de Contribuintes (CNC) da NFS-e. */
  async consultarCadastro(filtro: {
    codigoMunicipio?: string | number;
    inscricaoFederal?: string;
    indicadorMunicipal?: string;
  }): Promise<CadastroCnc> {
    return new ConsultaCncUseCase(this.adn('cnc/consulta')).execute(filtro);
  }

  /**
   * PDF do DANFSe pela chave de acesso: busca o XML da NFS-e no ADN e gera o PDF
   * localmente. A API de DANFSe do ADN (GET /danfse/{chave}) foi descontinuada
   * pela NT 008/2026; a geracao passou a ser responsabilidade do emissor.
   * Quem ja tem o XML pode chamar `danfseLocal` direto e evitar a consulta.
   */
  async danfse(chaveAcesso: string, options?: DanfseOptions): Promise<Buffer> {
    const consulta = await this.consultar(chaveAcesso);
    if (!consulta.encontrada || !consulta.xmlNfse) {
      throw new DFeError(`NFS-e não encontrada no ADN: ${chaveAcesso}`);
    }
    return this.danfseLocal(consulta.xmlNfse, options);
  }

  /**
   * Gera o PDF do DANFSe localmente a partir do XML da NFS-e autorizada
   * (DANFSe v2.1, NT 008). Não chama o ADN; requer `pdfkit` instalado.
   */
  async danfseLocal(xmlNfse: string, options?: DanfseOptions): Promise<Buffer> {
    return new GerarDanfseUseCase().execute(xmlNfse, options);
  }
}
