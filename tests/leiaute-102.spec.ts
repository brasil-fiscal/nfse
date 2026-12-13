import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CertificateData, CertificateProvider } from '@brasil-fiscal/core';
import { DefaultNFSeXmlBuilder } from '../src/infra/xml/NFSeXmlBuilder';
import { CancelamentoEventoBuilder } from '../src/infra/xml/CancelamentoEventoBuilder';
import { getAdnBaseUrl } from '../src/shared/constants/adn-urls';
import { NFSeCore } from '../src/core/NFSeCore';
import { gzipBase64, gunzipBase64 } from '../src/shared/helpers/compression';
import type { NFSeTransport, NFSeHttpResponse, NFSeBinaryResponse } from '../src/contracts/NFSeTransport';
import type { DPSProps } from '../src/domain/dps';

// CNPJ alfanumérico de exemplo da RFB e chave no formato da NT 009 (item 2.17).
const CNPJ_ALFA = '12.ABC.345/01DE-35';
const CHAVE_ALFA = '51056062212ABC34501DE350000000000042270100001A7K93';

const dps: DPSProps = {
  ambiente: 2,
  dataEmissao: new Date('2027-01-20T13:14:00Z'),
  serie: 1,
  numero: 42,
  codigoMunicipioEmissor: '5105606',
  prestador: { cnpj: CNPJ_ALFA, inscricaoMunicipal: '998877', optanteSimplesNacional: 3, regimeApuracaoSN: 1 },
  tomador: { cnpj: '11222333000181', nome: 'Cliente Exemplo S/A', email: 'fiscal@cliente.exemplo' },
  servico: { codigoMunicipioPrestacao: '5105606', codigoTributacaoNacional: '010101', descricao: 'Desenvolvimento' },
  valores: { valorServico: 1000, percentualTotalTributosSN: 6 },
  ibsCbs: { finNFSe: '0', cIndOp: '100301', indDest: 0, cst: '000', cClassTrib: '000001' }
};

const temXmllint = !spawnSync('xmllint', ['--version']).error;

/** Erros do xmllint contra o XSD oficial (o libxml2 erra nas âncoras ^...$ de alguns patterns). */
function xsdErros(xml: string, xsd: string): string[] {
  const file = join(mkdtempSync(join(tmpdir(), 'nfse102-')), 'doc.xml');
  writeFileSync(file, xml);
  const r = spawnSync('xmllint', ['--noout', '--schema', join(__dirname, '..', 'schemas', xsd), file], { encoding: 'utf-8' });
  return r.stderr.split('\n').filter((l) => l.includes('validity error') && !l.includes("pattern '^"));
}

const build102 = (d: DPSProps) => new DefaultNFSeXmlBuilder({ leiaute: '1.02' }).build(d);

test('DPS 1.02: raiz versao="1.02", Id e CNPJ alfanuméricos', () => {
  const xml = build102(dps);
  assert.match(xml, /<DPS xmlns="http:\/\/www\.sped\.fazenda\.gov\.br\/nfse" versao="1\.02">/);
  assert.match(xml, /<infDPS Id="DPS5105606212ABC34501DE3500001000000000000042">/);
  assert.match(xml, /<prest><CNPJ>12ABC34501DE35<\/CNPJ>/);
});

test('DPS 1.02: finNFSe e indDest em infDPS; CST/cClassTrib direto em trib', () => {
  const xml = build102(dps);
  assert.ok(xml.indexOf('<tpEmit>') < xml.indexOf('<finNFSe>'));
  assert.ok(xml.indexOf('<finNFSe>') < xml.indexOf('<cLocEmi>'));
  assert.ok(xml.indexOf('</toma>') < xml.indexOf('<indDest>'));
  assert.ok(xml.indexOf('<indDest>') < xml.indexOf('<serv>'));
  assert.match(xml, /<IBSCBS><cIndOp>100301<\/cIndOp><valores><trib><CST>000<\/CST><cClassTrib>000001<\/cClassTrib><\/trib><\/valores><\/IBSCBS>/);
  assert.doesNotMatch(xml, /<gIBSCBS>/);
});

test('DPS 1.02: tomador com CNPJ alfanumérico', () => {
  const xml = build102({ ...dps, tomador: { ...dps.tomador, cnpj: CNPJ_ALFA } });
  assert.match(xml, /<toma><CNPJ>12ABC34501DE35<\/CNPJ>/);
});

test('DPS 1.02 valida no XSD oficial DPS_v1.02', (t) => {
  if (!temXmllint) return t.skip('xmllint indisponível');
  assert.deepEqual(xsdErros(build102(dps), '1.02/DPS_v1.02.xsd'), []);
});

test('DPS 1.02 sem grupo IBS/CBS: finNFSe=0 e indDest=0 (obrigatórios) e valida no XSD', (t) => {
  const xml = build102({ ...dps, ibsCbs: undefined });
  assert.match(xml, /<finNFSe>0<\/finNFSe>/);
  assert.match(xml, /<indDest>0<\/indDest>/);
  assert.doesNotMatch(xml, /<IBSCBS>/);
  if (!temXmllint) return t.skip('xmllint indisponível');
  assert.deepEqual(xsdErros(xml, '1.02/DPS_v1.02.xsd'), []);
});

test('DPS 1.02 substituta: chSubstda alfanumérica preservada e válida no XSD', (t) => {
  const xml = build102({ ...dps, substituicao: { chaveSubstituida: CHAVE_ALFA, cMotivo: 99, xMotivo: 'Correcao do valor' } });
  assert.match(xml, new RegExp(`<chSubstda>${CHAVE_ALFA}</chSubstda>`));
  if (!temXmllint) return t.skip('xmllint indisponível');
  assert.deepEqual(xsdErros(xml, '1.02/DPS_v1.02.xsd'), []);
});

test('DPS 1.01 continua igual (versao 1.00, IBSCBS com finNFSe/indDest) e válida no XSD 1.01', (t) => {
  const numerico = { ...dps, prestador: { ...dps.prestador, cnpj: '50516724000160' } };
  const xml = new DefaultNFSeXmlBuilder().build(numerico);
  assert.match(xml, /versao="1\.00"/);
  assert.match(xml, /<IBSCBS><finNFSe>0<\/finNFSe><cIndOp>100301<\/cIndOp><indDest>0<\/indDest><valores><trib><gIBSCBS>/);
  if (!temXmllint) return t.skip('xmllint indisponível');
  assert.deepEqual(xsdErros(xml, '1.01/DPS_v1.01.xsd'), []);
});

const cancelamento = {
  chaveAcesso: CHAVE_ALFA,
  cMotivo: 1,
  xMotivo: 'Cancelamento por erro na emissao da nota',
  autorCnpj: CNPJ_ALFA,
  ambiente: 2 as const,
  dataEvento: new Date('2027-01-21T12:00:00Z')
};

test('evento 1.02: versao="1.02", Id PRE + chave alfanumérica + 101101, CNPJAutor alfanumérico', () => {
  const xml = new CancelamentoEventoBuilder('1.02').build(cancelamento);
  assert.match(xml, /<pedRegEvento xmlns="http:\/\/www\.sped\.fazenda\.gov\.br\/nfse" versao="1\.02">/);
  assert.match(xml, new RegExp(`<infPedReg Id="PRE${CHAVE_ALFA}101101">`));
  assert.match(xml, new RegExp(`<chNFSe>${CHAVE_ALFA}</chNFSe>`));
  assert.match(xml, /<CNPJAutor>12ABC34501DE35<\/CNPJAutor>/);
});

test('evento 1.02 valida no XSD oficial pedRegEvento_v1.02', (t) => {
  if (!temXmllint) return t.skip('xmllint indisponível');
  assert.deepEqual(xsdErros(new CancelamentoEventoBuilder('1.02').build(cancelamento), '1.02/pedRegEvento_v1.02.xsd'), []);
});

test('URLs: produção 1.02 vai para /v2; produção restrita tem endpoint único; default segue 1.01', () => {
  assert.equal(getAdnBaseUrl('producao', '1.02'), 'https://sefin.nfse.gov.br/v2');
  assert.equal(getAdnBaseUrl('producao', '1.01'), 'https://sefin.nfse.gov.br/SefinNacional');
  assert.equal(getAdnBaseUrl('producao'), 'https://sefin.nfse.gov.br/SefinNacional');
  assert.equal(getAdnBaseUrl('homologacao', '1.02'), 'https://sefin.producaorestrita.nfse.gov.br/SefinNacional');
});

function fakeCert(): CertificateProvider {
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

test('NFSeCore com leiaute 1.02: emite em /v2, DPS 1.02 assinada; cancela com evento 1.02', async () => {
  const posts: { url: string; body: Record<string, string> }[] = [];
  const transport: NFSeTransport = {
    async postJson(url, body): Promise<NFSeHttpResponse> {
      posts.push({ url, body: body as Record<string, string> });
      return {
        statusCode: 201,
        body: JSON.stringify({ chaveAcesso: CHAVE_ALFA, idDps: 'x', nfseXmlGZipB64: gzipBase64('<NFSe/>') })
      };
    },
    async get(): Promise<NFSeHttpResponse> {
      throw new Error('não usado');
    },
    async getBinary(): Promise<NFSeBinaryResponse> {
      throw new Error('não usado');
    }
  };
  const core = NFSeCore.create({
    pfx: Buffer.alloc(0),
    senha: '',
    ambiente: 'producao',
    codigoMunicipio: '5105606',
    leiaute: '1.02',
    certificate: fakeCert(),
    transport
  });

  const r = await core.emitir({ ...dps, ambiente: undefined });
  assert.equal(posts[0].url, 'https://sefin.nfse.gov.br/v2/nfse');
  const enviado = gunzipBase64(posts[0].body.dpsXmlGZipB64);
  assert.match(enviado, /<DPS [^>]*versao="1\.02"/);
  assert.match(enviado, /<tpAmb>1<\/tpAmb>/);
  assert.match(enviado, /<Signature[\s\S]*<Reference URI="#DPS5105606212ABC34501DE35/);
  assert.equal(r.chaveAcesso, CHAVE_ALFA);

  await core.cancelar({ ...cancelamento, ambiente: undefined });
  assert.equal(posts[1].url, `https://sefin.nfse.gov.br/v2/nfse/${CHAVE_ALFA}/eventos`);
  const evento = gunzipBase64(Object.values(posts[1].body)[0]);
  assert.match(evento, /<pedRegEvento [^>]*versao="1\.02"/);
});
