/**
 * URLs do Ambiente de Dados Nacional (ADN) da NFS-e.
 * Portal: https://www.nfse.gov.br
 *
 * A NFS-e padrao nacional usa API REST (nao SOAP).
 * Todos os municipios aderentes usam o mesmo endpoint nacional.
 */

export type NFSeEnvironment = 'homologacao' | 'producao';

/**
 * Leiaute da DPS/NFS-e. Em producao os dois rodam em paralelo, em bases
 * diferentes: 1.01 (NT 004 + NT 007) em /SefinNacional e 1.02 (NT 009: CNPJ e
 * chave alfanumericos) em /v2. A producao restrita tem um endpoint so.
 */
export type LeiauteNFSe = '1.01' | '1.02';

const ADN_URLS: Record<NFSeEnvironment, Record<LeiauteNFSe, string>> = {
  homologacao: {
    '1.01': 'https://sefin.producaorestrita.nfse.gov.br/SefinNacional',
    '1.02': 'https://sefin.producaorestrita.nfse.gov.br/SefinNacional'
  },
  producao: {
    '1.01': 'https://sefin.nfse.gov.br/SefinNacional',
    '1.02': 'https://sefin.nfse.gov.br/v2'
  }
};

/**
 * URL base da API REST da Sefin Nacional/ADN para o ambiente e o leiaute.
 */
export function getAdnBaseUrl(environment: NFSeEnvironment, leiaute: LeiauteNFSe = '1.01'): string {
  return ADN_URLS[environment][leiaute];
}

/**
 * Endpoints da API REST do ADN.
 */
export const ADN_ENDPOINTS = {
  /** Enviar DPS (Declaracao de Prestacao de Servicos) para gerar NFS-e */
  enviarDps: '/dps',
  /** Consultar NFS-e por chave de acesso */
  consultarPorChave: '/nfse',
  /** Consultar NFS-e por numero do RPS */
  consultarPorRps: '/nfse/rps',
  /** Cancelar NFS-e */
  cancelar: '/nfse/cancelar',
  /** Substituir NFS-e */
  substituir: '/nfse/substituir',
  /** Consultar DANFSe (PDF) */
  danfse: '/danfse',
  /** Eventos da NFS-e */
  eventos: '/nfse/eventos'
} as const;

/** Serviços do ADN além da emissão (Sefin): distribuição, parametrização e CNC. */
export type AdnServico = 'contribuintes' | 'parametrizacao' | 'cnc/consulta';

const ADN_SERVICOS: Record<NFSeEnvironment, string> = {
  homologacao: 'https://adn.producaorestrita.nfse.gov.br',
  producao: 'https://adn.nfse.gov.br'
};

/** URL base de um serviço do ADN (ex.: https://adn.nfse.gov.br/contribuintes). */
export function getAdnServicoUrl(environment: NFSeEnvironment, servico: AdnServico): string {
  return `${ADN_SERVICOS[environment]}/${servico}`;
}
