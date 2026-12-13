import { DFeError } from '@brasil-fiscal/core';
import { parseNFSeXml } from '../../infra/danfse/xml-parser';
import { DanfseGenerator } from '../../infra/danfse/DanfseGenerator';
import type { DanfseOptions } from '../../infra/danfse/DanfseGenerator';

export type { DanfseData, DanfsePessoa } from '../../infra/danfse/xml-parser';
export type { DanfseOptions } from '../../infra/danfse/DanfseGenerator';

/**
 * Gera o PDF do DANFSe v2.1 (NT SE/CGNFS-e 008 v1.03) a partir do XML da NFS-e
 * autorizada (leiautes 1.01 e 1.02). A API /danfse do ADN foi descontinuada.
 * Não precisa de certificado. Requer `pdfkit`; `qrcode` é opcional (sem ele a
 * URL de consulta sai em texto no lugar do QR Code).
 */
export class GerarDanfseUseCase {
  private readonly generator = new DanfseGenerator();

  async execute(xmlNfse: string, options?: DanfseOptions): Promise<Buffer> {
    if (!xmlNfse || !xmlNfse.includes('<infNFSe')) {
      throw new DFeError('XML inválido: deve conter o elemento <infNFSe> da NFS-e autorizada');
    }
    return this.generator.generate(parseNFSeXml(xmlNfse), options);
  }
}
