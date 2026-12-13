import { test, describe } from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { gzipSync, gunzipSync } from 'node:zlib';
import { generateKeyPairSync } from 'node:crypto';
import { EventoNFSeBuilder } from '../src/infra/xml/EventoNFSeBuilder';
import { NFSeCore } from '../src/core/NFSeCore';
import type { NFSeTransport, NFSeHttpResponse } from '../src/contracts/NFSeTransport';
import type { CertificateData } from '@brasil-fiscal/core';
import type { LeiauteNFSe } from '../src/shared/constants/adn-urls';
import { codigoServicoParametrizacao } from '../src/application/use-cases/adn-consulta';
import { readFileSync } from 'node:fs';

const CHAVE = '51056062221952249000177000000000000826118798593760';
const base = { chaveAcesso: CHAVE, autorCnpj: '50516724000160', ambiente: 2 as const, dataEvento: new Date('2026-12-12T22:34:48Z') };

function xsdValido(xml: string, versao: LeiauteNFSe): string {
  const dir = mkdtempSync(join(tmpdir(), 'pedreg-'));
  const file = join(dir, 'evento.xml');
  writeFileSync(file, xml);
  const xsd = join(__dirname, '..', 'schemas', versao, `pedRegEvento_v${versao}.xsd`);
  const r = spawnSync('xmllint', ['--noout', '--schema', xsd, file], { encoding: 'utf-8' });
  return r.status === 0 ? '' : r.stderr;
}

describe('Eventos da NFS-e enviados pelo contribuinte', () => {
  const casos = (b: EventoNFSeBuilder): [string, string, string][] => [
    ['101103', 'analise fiscal', b.analiseFiscalCancelamento({ ...base, cMotivo: 2, xMotivo: 'Servico nao prestado, cancelamento fora do prazo' })],
    ['202201', 'confirmacao prestador', b.confirmacao({ ...base, papel: 'prestador' })],
    ['203202', 'confirmacao tomador', b.confirmacao({ ...base, papel: 'tomador' })],
    ['204203', 'confirmacao intermediario', b.confirmacao({ ...base, papel: 'intermediario' })],
    ['202205', 'rejeicao prestador', b.rejeicao({ ...base, papel: 'prestador', cMotivo: 9, xMotivo: 'Valores divergentes do contratado & combinado' })],
    ['203206', 'rejeicao tomador', b.rejeicao({ ...base, papel: 'tomador', cMotivo: 1 })],
    ['204207', 'rejeicao intermediario', b.rejeicao({ ...base, papel: 'intermediario', cMotivo: 5 })]
  ];

  for (const versao of ['1.01', '1.02'] as const) {
    for (const [tp, nome, xml] of casos(new EventoNFSeBuilder(versao))) {
      test(`${tp} ${nome}: válido no XSD pedRegEvento ${versao}, Id PRE+chave+${tp}`, (t) => {
        if (spawnSync('xmllint', ['--version']).error) return t.skip('xmllint indisponível');
        assert.equal(xsdValido(xml, versao), '');
        assert.match(xml, new RegExp(`<infPedReg Id="PRE${CHAVE}${tp}">`));
        assert.match(xml, new RegExp(`<e${tp}><xDesc>`));
      });
    }
  }

  test('textos do xDesc, motivo escapado, rejeição sem xMotivo e validações', () => {
    const b = new EventoNFSeBuilder('1.02');
    assert.ok(b.confirmacao({ ...base, papel: 'intermediario' }).includes('<xDesc>Manifestação de NFS-e - Confirmação do Intermediário</xDesc>'));
    assert.ok(b.rejeicao({ ...base, papel: 'tomador', cMotivo: 9, xMotivo: 'Valor diferente & acima do combinado' }).includes('<xMotivo>Valor diferente &amp; acima do combinado</xMotivo>'));
    assert.ok(!b.rejeicao({ ...base, papel: 'tomador', cMotivo: 3 }).includes('xMotivo'));
    assert.throws(() => b.rejeicao({ ...base, papel: 'tomador', cMotivo: 6 as never }), /1 a 5 ou 9/);
    assert.throws(() => b.analiseFiscalCancelamento({ ...base, cMotivo: 1, xMotivo: 'curto' }), /15 e 255/);
    assert.throws(() => b.confirmacao({ ...base, papel: 'fisco' as never }), /papel/);
  });
});

type Chamada = { url: string; metodo: string; body?: unknown };
function fake(resposta: (c: Chamada) => NFSeHttpResponse): { transport: NFSeTransport; chamadas: Chamada[] } {
  const chamadas: Chamada[] = [];
  const transport = {
    get: async (url: string): Promise<NFSeHttpResponse> => {
      const c = { url, metodo: 'GET' };
      chamadas.push(c);
      return resposta(c);
    },
    postJson: async (url: string, body: unknown): Promise<NFSeHttpResponse> => {
      const c = { url, metodo: 'POST', body };
      chamadas.push(c);
      return resposta(c);
    }
  } as unknown as NFSeTransport;
  return { transport, chamadas };
}
const chave = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const cert = {
  load: async (): Promise<CertificateData> =>
    ({ privateKey: chave, certPem: '-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----' }) as unknown as CertificateData
};
const signer = { sign: (x: string): string => x };
const core = (transport: NFSeTransport, ambiente: 'homologacao' | 'producao' = 'homologacao'): NFSeCore =>
  NFSeCore.create({ pfx: Buffer.alloc(0), senha: '', ambiente, codigoMunicipio: '5103403', transport, certificate: cert, xmlSigner: signer });

describe('NFSeCore — eventos novos', () => {
  test('confirmar/rejeitar/solicitarAnaliseCancelamento: POST /nfse/{chave}/eventos com o pedRegEvento comprimido', async () => {
    const { transport, chamadas } = fake(() => ({ statusCode: 201, body: '{}' }));
    const c = core(transport);
    await c.confirmar({ chaveAcesso: CHAVE, autorCnpj: '50516724000160', papel: 'tomador' });
    await c.rejeitar({ chaveAcesso: CHAVE, autorCnpj: '50516724000160', papel: 'prestador', cMotivo: 2 });
    await c.solicitarAnaliseCancelamento({ chaveAcesso: CHAVE, autorCnpj: '50516724000160', cMotivo: 9, xMotivo: 'Cancelamento fora do prazo legal' });
    assert.deepEqual(chamadas.map((x) => x.url), Array(3).fill(`https://sefin.producaorestrita.nfse.gov.br/SefinNacional/nfse/${CHAVE}/eventos`));
    const xmls = chamadas.map((x) => gunzipSync(Buffer.from((x.body as { pedidoRegistroEventoXmlGZipB64: string }).pedidoRegistroEventoXmlGZipB64, 'base64')).toString());
    assert.ok(xmls[0].includes('<e203202>') && xmls[0].includes('<tpAmb>2</tpAmb>'));
    assert.ok(xmls[1].includes('<e202205>'));
    assert.ok(xmls[2].includes('<e101103>'));
  });
});

describe('Distribuição do ADN (contribuintes)', () => {
  const xmlNfse = '<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse"><infNFSe Id="NFS1"/></NFSe>';
  const gz = gzipSync(Buffer.from(xmlNfse)).toString('base64');

  test('porNsu: URL, parâmetros, XML descomprimido, último NSU', async () => {
    const { transport, chamadas } = fake(() => ({
      statusCode: 200,
      body: JSON.stringify({
        TipoConsulta: 'CnpjBase',
        StatusProcessamento: 'DOCUMENTOS_LOCALIZADOS',
        LoteDFe: [
          { NSU: 41, ChaveAcesso: CHAVE, TipoDocumento: 'NFSE', ArquivoXml: gz, DataHoraGeracao: '2026-12-12T10:00:00' },
          { NSU: 43, ChaveAcesso: CHAVE, TipoDocumento: 'EVENTO', TipoEvento: 'CONFIRMACAO_TOMADOR', ArquivoXml: '<evento/>' }
        ],
        Alertas: [{ Codigo: 'A1', Descricao: 'alerta' }],
        Erros: []
      })
    }));
    const r = await core(transport, 'producao').distribuicaoPorNsu(40, { cnpjConsulta: '50.516.724/0002-41', lote: false });
    assert.equal(chamadas[0].url, 'https://adn.nfse.gov.br/contribuintes/DFe/40?cnpjConsulta=50516724000241&lote=false');
    assert.equal(r.status, 'DOCUMENTOS_LOCALIZADOS');
    assert.equal(r.tipoConsulta, 'CnpjBase');
    assert.equal(r.documentos[0].xml, xmlNfse);
    assert.equal(r.documentos[1].xml, '<evento/>');
    assert.equal(r.documentos[1].tipoEvento, 'CONFIRMACAO_TOMADOR');
    assert.equal(r.ultimoNsu, 43);
    assert.deepEqual(r.alertas, [{ codigo: 'A1', descricao: 'alerta', complemento: undefined }]);
  });

  test('404 "nenhum documento" não é erro; camelCase também é lido; 400 vira NFSeRejectError', async () => {
    const vazio = fake(() => ({ statusCode: 404, body: JSON.stringify({ statusProcessamento: 'NENHUM_DOCUMENTO_LOCALIZADO', erros: [{ codigo: 'E2220', descricao: 'Nenhum documento' }] }) }));
    const r = await core(vazio.transport).distribuicaoPorNsu(99);
    assert.equal(r.status, 'NENHUM_DOCUMENTO_LOCALIZADO');
    assert.deepEqual(r.documentos, []);
    assert.equal(r.ultimoNsu, 99);
    assert.equal(r.erros[0].codigo, 'E2220');
    const erro = fake(() => ({ statusCode: 400, body: JSON.stringify({ Erros: [{ Codigo: 'E2245', Descricao: 'Nao ha procuracao' }] }) }));
    await assert.rejects(() => core(erro.transport).distribuicaoPorNsu(0, { cpfConsulta: '52998224725' }), (e: Error) => e.message.includes('E2245') || /400/.test(e.message));
    await assert.rejects(() => core(erro.transport).distribuicaoPorNsu(0, { cnpjConsulta: '1', cpfConsulta: '2' }), /E2244/);
  });

  test('primeiroNsu e eventos por chave', async () => {
    const { transport, chamadas } = fake((c) =>
      c.url.includes('PrimeiroNSU')
        ? { statusCode: 200, body: JSON.stringify({ StatusProcessamento: 'DOCUMENTOS_LOCALIZADOS', PrimeiroNSU: 1234 }) }
        : { statusCode: 200, body: JSON.stringify({ StatusProcessamento: 'DOCUMENTOS_LOCALIZADOS', LoteDFe: [{ NSU: 5, ChaveAcesso: CHAVE, TipoDocumento: 'EVENTO', TipoEvento: 'CANCELAMENTO', ArquivoXml: gz }] }) }
    );
    const c = core(transport);
    assert.equal((await c.primeiroNsu(new Date(2026, 11, 1))).nsu, 1234);
    assert.equal(chamadas[0].url, 'https://adn.producaorestrita.nfse.gov.br/contribuintes/DFe/PrimeiroNSU/2026-12-01');
    const ev = await c.distribuicaoEventos(CHAVE);
    assert.equal(chamadas[1].url, `https://adn.producaorestrita.nfse.gov.br/contribuintes/NFSe/${CHAVE}/Eventos`);
    assert.equal(ev.documentos[0].tipoEvento, 'CANCELAMENTO');
  });
});

describe('Parâmetros municipais e CNC', () => {
  test('caminhos de cada consulta, competência yyyy-MM-dd e 404 = não cadastrado', async () => {
    const { transport, chamadas } = fake((c) =>
      c.url.endsWith('/convenio')
        ? { statusCode: 200, body: JSON.stringify({ mensagem: 'ok', parametrosConvenio: { tipoConvenioDeserializationSetter: 1, aderenteAmbienteNacional: 1, aderenteEmissorNacional: 0, aderenteMAN: -1, permiteAproveitametoDeCreditos: false } }) }
        : c.url.endsWith('/servicos')
          ? { statusCode: 200, body: JSON.stringify({ servicos: [{ codigoTributacaoNacional: '010101', descricao: 'Analise', aliquota: 2 }] }) }
          : { statusCode: 404, body: JSON.stringify({ mensagem: 'Nao encontrado' }) }
    );
    const p = core(transport).parametrosMunicipais;
    const conv = await p.convenio(5103403);
    assert.deepEqual(conv.dados, { tipoConvenio: 1, aderenteAmbienteNacional: 1, aderenteEmissorNacional: 0, situacaoEmissaoPadraoContribuintesRFB: undefined, aderenteMAN: -1, permiteAproveitametoDeCreditos: false });
    assert.equal((await p.servicos('5103403', '2026-12-01')).dados?.[0].aliquota, 2);
    const ali = await p.aliquota('5103403', '010101', new Date(2026, 11, 1));
    assert.equal(ali.encontrado, false);
    assert.equal(ali.mensagem, 'Nao encontrado');
    await p.historicoAliquotas('5103403', '010101');
    await p.regimesEspeciais('5103403', '010101', '2026-12-01');
    await p.retencoes('5103403', '2026-12-01');
    await p.excecoesRetencao('5103403', '2026-12-01');
    await p.beneficio('5103403', '510340301000001', '2026-12-01');
    const B = 'https://adn.producaorestrita.nfse.gov.br/parametrizacao/5103403';
    assert.deepEqual(chamadas.map((c) => c.url), [
      `${B}/convenio`,
      `${B}/2026-12-01/servicos`,
      `${B}/01.01.01.000/2026-12-01/aliquota`,
      `${B}/01.01.01.000/historicoaliquotas`,
      `${B}/01.01.01.000/2026-12-01/regimes_especiais`,
      `${B}/2026-12-01/retencoes`,
      `${B}/2026-12-01/retencoes/excecoes`,
      `${B}/510340301000001/2026-12-01/beneficio`
    ]);
    await assert.rejects(() => p.convenio('51034'), /7 digitos/);
  });

  test('CNC: GET /cnc/consulta/cad com filtros e XML descomprimido', async () => {
    const xml = '<CNC xmlns="http://www.sped.fazenda.gov.br/nfse"/>';
    const { transport, chamadas } = fake(() => ({
      statusCode: 200,
      body: JSON.stringify({ StatusProcessamento: 'DOCUMENTOS_LOCALIZADOS', LoteConsultaCNC: [{ NSU: 7, ArquivoXml: gzipSync(Buffer.from(xml)).toString('base64') }] })
    }));
    const r = await core(transport).consultarCadastro({ codigoMunicipio: 5103403, inscricaoFederal: '03.542.449/0001-70' });
    assert.equal(chamadas[0].url, 'https://adn.producaorestrita.nfse.gov.br/cnc/consulta/cad?codMunicipio=5103403&inscricaoFederal=03542449000170');
    assert.equal(r.cadastros[0].xml, xml);
    await assert.rejects(() => core(transport).consultarCadastro({}), /Informe/);
  });
});

describe('Ajustes vistos na produção restrita', () => {
  test('código do serviço: 6, 9 dígitos ou com pontos viram XX.XX.XX.XXX', () => {
    assert.equal(codigoServicoParametrizacao('010101'), '01.01.01.000');
    assert.equal(codigoServicoParametrizacao('010101002'), '01.01.01.002');
    assert.equal(codigoServicoParametrizacao('01.01.01.000'), '01.01.01.000');
    assert.throws(() => codigoServicoParametrizacao('0101'), /6 digitos/);
  });

  test('distribuição sem inscrição informada usa o CNPJ do certificado', async (t) => {
    if (spawnSync('openssl', ['version']).error) return t.skip('openssl indisponível');
    const dir = mkdtempSync(join(tmpdir(), 'cert-'));
    const r = spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(dir, 'k.pem'), '-out', join(dir, 'c.pem'), '-days', '1', '-subj', '/CN=EMPRESA TESTE:03542449000170']);
    assert.equal(r.status, 0);
    const certPem = readFileSync(join(dir, 'c.pem'), 'utf-8');
    const { transport, chamadas } = fake(() => ({ statusCode: 404, body: JSON.stringify({ StatusProcessamento: 'NENHUM_DOCUMENTO_LOCALIZADO' }) }));
    const c = NFSeCore.create({ pfx: Buffer.alloc(0), senha: '', ambiente: 'homologacao', codigoMunicipio: '5103403', transport, certificate: { load: async () => ({ certPem }) as unknown as CertificateData } });
    await c.distribuicaoPorNsu(0);
    await c.distribuicaoPorNsu(0, { cpfConsulta: '52998224725' });
    assert.equal(chamadas[0].url, 'https://adn.producaorestrita.nfse.gov.br/contribuintes/DFe/0?cnpjConsulta=03542449000170');
    assert.equal(chamadas[1].url, 'https://adn.producaorestrita.nfse.gov.br/contribuintes/DFe/0?cpfConsulta=52998224725');
  });

  test('erro da consulta não fala em DPS e traz a mensagem do ADN', async () => {
    const { transport } = fake(() => ({ statusCode: 400, body: JSON.stringify({ aliquotas: null, mensagem: 'Chamada mal formada.' }) }));
    await assert.rejects(() => core(transport).parametrosMunicipais.aliquota('5103403', '010101', '2026-12-01'), /ADN rejeitou a consulta \(HTTP 400\): \[\] Chamada mal formada\./);
  });
});

describe('Leiaute na produção restrita (aceita só 1.02)', () => {
  test('homologação: leiaute padrão 1.02; eventos sempre versao 1.02, mesmo com leiaute 1.01', async () => {
    const { transport, chamadas } = fake(() => ({ statusCode: 201, body: '{}' }));
    const pedido = (i: number): string =>
      gunzipSync(Buffer.from((chamadas[i].body as { pedidoRegistroEventoXmlGZipB64: string }).pedidoRegistroEventoXmlGZipB64, 'base64')).toString();
    const ev = { chaveAcesso: CHAVE, autorCnpj: '50516724000160' };
    const mk = (ambiente: 'homologacao' | 'producao', leiaute?: LeiauteNFSe): NFSeCore =>
      NFSeCore.create({ pfx: Buffer.alloc(0), senha: '', ambiente, codigoMunicipio: '5103403', transport, certificate: cert, xmlSigner: signer, leiaute });
    await mk('homologacao').confirmar({ ...ev, papel: 'tomador' });
    await mk('homologacao', '1.01').cancelar({ ...ev, cMotivo: 1, xMotivo: 'Cancelamento de teste em homologacao' });
    await mk('producao').confirmar({ ...ev, papel: 'tomador' });
    await mk('producao', '1.02').confirmar({ ...ev, papel: 'tomador' });
    assert.match(pedido(0), /<pedRegEvento [^>]*versao="1\.02"/);
    assert.match(pedido(1), /<pedRegEvento [^>]*versao="1\.02"/);
    assert.match(pedido(2), /<pedRegEvento [^>]*versao="1\.00"/);
    assert.match(pedido(3), /<pedRegEvento [^>]*versao="1\.02"/);
    assert.ok(chamadas[3].url.startsWith('https://sefin.nfse.gov.br/v2/'));
  });
});
