// Core
export { NFSeCore } from './core/NFSeCore';
export type { NFSeCoreConfig, NFSeAmbiente } from './core/NFSeCore';
export type {
  EmitirResult,
  ConsultarResult,
  CancelarResult,
  ConsultaDpsResult,
  ConsultaEventosResult
} from './core/types';

// Domínio (DPS)
export type {
  DPSProps,
  DPSAmbiente,
  PrestadorDPS,
  TomadorDPS,
  EnderecoTomadorDPS,
  ServicoDPS,
  ValoresDPS,
  SubstituicaoDPS,
  IBSCBSDps,
  DataDPS,
  IdentificacaoDPS,
  EnderecoDPS,
  EnderecoExteriorDPS,
  EnderecoSimplesDPS,
  PessoaDPS,
  IntermediarioDPS,
  DestinatarioDPS,
  ComercioExteriorDPS,
  ObraDPS,
  EventoDPS,
  InformacoesComplementaresDPS,
  DocumentoAjusteBCDPS,
  AjusteBaseCalculoDPS,
  PisCofinsDPS,
  TributosFederaisDPS,
  ImovelDPS,
  CondominiosDPS
} from './domain/dps';

// Domínio (eventos)
export type { CancelamentoInput, MotivoCancelamento } from './domain/evento';

// DANFSe local (PDF a partir do XML autorizado)
export { GerarDanfseUseCase } from './application/use-cases/GerarDanfseUseCase';
export type { DanfseData, DanfsePessoa, DanfseOptions } from './application/use-cases/GerarDanfseUseCase';
export { parseNFSeXml } from './infra/danfse/xml-parser';
export { DanfseGenerator } from './infra/danfse/DanfseGenerator';

// Contratos
export type { NFSeXmlBuilder } from './contracts/NFSeXmlBuilder';
export type { NFSeTransport, NFSeHttpResponse, NFSeBinaryResponse } from './contracts/NFSeTransport';

// Infra
export { DefaultNFSeXmlBuilder } from './infra/xml/NFSeXmlBuilder';
export type { NFSeXmlBuilderOptions } from './infra/xml/NFSeXmlBuilder';
export { NFSeXmlSigner } from './infra/xml/NFSeXmlSigner';
export { CancelamentoEventoBuilder } from './infra/xml/CancelamentoEventoBuilder';
export { NFSeHttpTransport } from './infra/http/NFSeHttpTransport';

// Helpers
export { gerarIdDps } from './shared/helpers/dps-id';
export type { DpsIdParams } from './shared/helpers/dps-id';
export { gerarIdEvento, normalizeNPedRegEvento, TP_EVENTO_CANCELAMENTO } from './shared/helpers/evento-id';
export type { EventoIdParams } from './shared/helpers/evento-id';
export { gzipBase64, gunzipBase64 } from './shared/helpers/compression';

// URLs ADN
export { getAdnBaseUrl, ADN_ENDPOINTS } from './shared/constants/adn-urls';
export type { NFSeEnvironment, LeiauteNFSe } from './shared/constants/adn-urls';

// Erros
export { NFSeRejectError } from './shared/errors/NFSeRejectError';
export type { NFSeErro } from './shared/errors/NFSeRejectError';

// Re-export core utilities
export {
  A1CertificateProvider,
  DefaultXmlSigner,
  NodeHttpSefazTransport,
  DFeError,
  CertificateError,
  SefazRejectError
} from '@brasil-fiscal/core';
export type {
  CertificateProvider,
  CertificateData,
  SefazTransport,
  XmlSigner
} from '@brasil-fiscal/core';
