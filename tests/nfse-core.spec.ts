import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NFSeCore } from '../src/core/NFSeCore';
import { gzipBase64, gunzipBase64 } from '../src/shared/helpers/compression';
import type { NFSeTransport, NFSeHttpResponse, NFSeBinaryResponse } from '../src/contracts/NFSeTransport';
import type { CertificateProvider, CertificateData } from '@brasil-fiscal/core';
import { DPSProps } from '../src/domain/dps';

function fakeCertProvider(): CertificateProvider {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const cert: CertificateData = {
    pfx: Buffer.alloc(0),
    password: '',
    notAfter: new Date('2030-01-01'),
    privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    certPem: '-----BEGIN CERTIFICATE-----\nQUJD\n-----END CERTIFICATE-----'
  };
  return { load: async () => cert };
}

const dps: DPSProps = {
  serie: 1,
  numero: 1,
  prestador: { cnpj: '50516724000160' },
  servico: { codigoMunicipioPrestacao: '3106200', codigoTributacaoNacional: '010501', descricao: 'Servico' },
  valores: { valorServico: 100 }
};

test('emitir usa a URL de homologação e preenche defaults (tpAmb, cLocEmi)', async () => {
  let sentUrl = '';
  const transport: NFSeTransport = {
    async postJson(url): Promise<NFSeHttpResponse> {
      sentUrl = url;
      return { statusCode: 201, body: JSON.stringify({ chaveAcesso: '9'.repeat(50), idDps: 'NFS1', nfseXmlGZipB64: gzipBase64('<NFSe/>') }) };
    },
    async get(): Promise<NFSeHttpResponse> {
      throw new Error('não usado neste teste');
    },
    async getBinary(): Promise<NFSeBinaryResponse> {
      throw new Error('não usado neste teste');
    }
  };

  const core = NFSeCore.create({
    pfx: Buffer.alloc(0),
    senha: '',
    ambiente: 'homologacao',
    codigoMunicipio: '3106200',
    certificate: fakeCertProvider(),
    transport
  });

  const result = await core.emitir(dps);
  assert.equal(sentUrl, 'https://sefin.producaorestrita.nfse.gov.br/SefinNacional/nfse');
  assert.equal(result.autorizada, true);
  assert.equal(result.chaveAcesso, '9'.repeat(50));
});

test('consultar faz GET na URL de homologação com a chave e retorna a NFS-e', async () => {
  const chave = '7'.repeat(50);
  let sentUrl = '';
  const transport: NFSeTransport = {
    async postJson(): Promise<NFSeHttpResponse> {
      throw new Error('não usado neste teste');
    },
    async get(url): Promise<NFSeHttpResponse> {
      sentUrl = url;
      return { statusCode: 200, body: JSON.stringify({ chaveAcesso: chave, nfseXmlGZipB64: gzipBase64('<NFSe>x</NFSe>') }) };
    },
    async getBinary(): Promise<NFSeBinaryResponse> {
      throw new Error('não usado neste teste');
    }
  };

  const core = NFSeCore.create({
    pfx: Buffer.alloc(0),
    senha: '',
    ambiente: 'homologacao',
    codigoMunicipio: '3106200',
    certificate: fakeCertProvider(),
    transport
  });

  const result = await core.consultar(chave);
  assert.equal(sentUrl, `https://sefin.producaorestrita.nfse.gov.br/SefinNacional/nfse/${chave}`);
  assert.equal(result.encontrada, true);
  assert.equal(result.xmlNfse, '<NFSe>x</NFSe>');
});

test('cancelar assina o evento e envia ao endpoint de eventos da chave', async () => {
  const chave = '5'.repeat(50);
  let sentUrl = '';
  let sentBody: any = null;
  const transport: NFSeTransport = {
    async postJson(url, body): Promise<NFSeHttpResponse> {
      sentUrl = url;
      sentBody = body;
      return { statusCode: 200, body: JSON.stringify({ eventoXmlGZipB64: gzipBase64('<evento/>') }) };
    },
    async get(): Promise<NFSeHttpResponse> {
      throw new Error('não usado neste teste');
    },
    async getBinary(): Promise<NFSeBinaryResponse> {
      throw new Error('não usado neste teste');
    }
  };

  const core = NFSeCore.create({
    pfx: Buffer.alloc(0),
    senha: '',
    ambiente: 'homologacao',
    codigoMunicipio: '3106200',
    certificate: fakeCertProvider(),
    transport
  });

  const result = await core.cancelar({
    chaveAcesso: chave,
    cMotivo: 1,
    xMotivo: 'Cancelamento por erro na emissao da nota',
    autorCnpj: '50516724000160'
  });

  assert.equal(sentUrl, `https://sefin.producaorestrita.nfse.gov.br/SefinNacional/nfse/${chave}/eventos`);
  assert.ok(sentBody.pedidoRegistroEventoXmlGZipB64);
  assert.equal(result.registrado, true);
  assert.equal(result.chaveAcesso, chave);
});

test('substituir emite nova DPS com o grupo subst e retorna EmitirResult', async () => {
  const chSubst = '6'.repeat(50);
  let sentUrl = '';
  let sentBody: any = null;
  const transport: NFSeTransport = {
    async postJson(url, body): Promise<NFSeHttpResponse> {
      sentUrl = url;
      sentBody = body;
      return { statusCode: 201, body: JSON.stringify({ chaveAcesso: '1'.repeat(50), idDps: 'NFS1', nfseXmlGZipB64: gzipBase64('<NFSe/>') }) };
    },
    async get(): Promise<NFSeHttpResponse> {
      throw new Error('não usado neste teste');
    },
    async getBinary(): Promise<NFSeBinaryResponse> {
      throw new Error('não usado neste teste');
    }
  };

  const core = NFSeCore.create({
    pfx: Buffer.alloc(0),
    senha: '',
    ambiente: 'homologacao',
    codigoMunicipio: '3106200',
    certificate: fakeCertProvider(),
    transport
  });

  const result = await core.substituir(dps, { chaveSubstituida: chSubst, cMotivo: 1, xMotivo: 'Correcao' });

  assert.equal(sentUrl, 'https://sefin.producaorestrita.nfse.gov.br/SefinNacional/nfse');
  const enviado = gunzipBase64(sentBody.dpsXmlGZipB64);
  assert.match(enviado, new RegExp(`<subst><chSubstda>${chSubst}</chSubstda>`));
  assert.match(enviado, /<Signature/);
  assert.equal(result.autorizada, true);
});

const XML_NFSE = readFileSync(join(__dirname, 'fixtures', 'nfse-autorizada.xml'), 'utf-8');
const CHAVE_FIXTURE = '51056062211222333000181000000000000126113842445389';

function transportConsulta(statusCode: number, urls: string[]): NFSeTransport {
  return {
    async postJson(): Promise<NFSeHttpResponse> {
      throw new Error('não usado neste teste');
    },
    async get(url): Promise<NFSeHttpResponse> {
      urls.push(url);
      const body =
        statusCode === 200
          ? JSON.stringify({ chaveAcesso: CHAVE_FIXTURE, nfseXmlGZipB64: gzipBase64(XML_NFSE) })
          : '';
      return { statusCode, body };
    },
    async getBinary(url): Promise<NFSeBinaryResponse> {
      urls.push(url);
      throw new Error('a API /danfse do ADN foi descontinuada (NT 008/2026)');
    }
  };
}

function coreCom(transport: NFSeTransport): NFSeCore {
  return NFSeCore.create({
    pfx: Buffer.alloc(0),
    senha: '',
    ambiente: 'homologacao',
    codigoMunicipio: '3106200',
    certificate: fakeCertProvider(),
    transport
  });
}

test('danfse busca o XML da NFS-e no ADN e gera o PDF localmente (NT 008/2026)', async () => {
  const urls: string[] = [];
  const pdf = await coreCom(transportConsulta(200, urls)).danfse(CHAVE_FIXTURE);

  assert.deepEqual(urls, [
    `https://sefin.producaorestrita.nfse.gov.br/SefinNacional/nfse/${CHAVE_FIXTURE}`
  ]);
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
});

test('danfse de NFS-e inexistente lança erro em vez de gerar PDF vazio', async () => {
  const urls: string[] = [];
  await assert.rejects(
    () => coreCom(transportConsulta(404, urls)).danfse(CHAVE_FIXTURE),
    /não encontrada/
  );
});
