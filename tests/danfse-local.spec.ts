import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { parseNFSeXml } from '../src/infra/danfse/xml-parser';
import { GerarDanfseUseCase } from '../src/application/use-cases/GerarDanfseUseCase';

const xml = readFileSync(join(__dirname, 'fixtures', 'nfse-autorizada.xml'), 'utf-8');
const xml102 = readFileSync(join(__dirname, 'fixtures', 'nfse-v102-simples.xml'), 'utf-8');
const CHAVE = '51056062211222333000181000000000000126113842445389';
const CHAVE_102 = '51056062212ABC34501DE350000000000042270100001A7K93';

/** Texto das linhas do PDF (pdfkit grava fontes padrão em hex WinAnsi dentro de streams deflate). */
function textoDoPdf(pdf: Buffer): string[] {
  const s = pdf.toString('latin1');
  const linhas: string[] = [];
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const ini = m.index + m[0].length;
    let conteudo: string;
    try {
      conteudo = inflateSync(pdf.subarray(ini, s.indexOf('endstream', ini))).toString('latin1');
    } catch {
      continue; // imagens
    }
    for (const tj of conteudo.match(/\[[^\]]*\]\s*TJ/g) ?? []) {
      const hex = (tj.match(/<([0-9a-f]+)>/g) ?? []).map((h) => h.slice(1, -1)).join('');
      linhas.push(Buffer.from(hex, 'hex').toString('latin1'));
    }
  }
  return linhas;
}

describe('parseNFSeXml (DANFSe v2.1, leiaute 1.01)', () => {
  const d = parseNFSeXml(xml);

  it('identificação: chave, URL do QR (NT 008), números e datas', () => {
    assert.equal(d.chaveAcesso, CHAVE);
    assert.equal(d.urlConsulta, `https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=${CHAVE}`);
    assert.equal(d.municipioEmissor, 'Matupá - MT');
    assert.equal(d.numeroNfse, '1');
    assert.equal(d.numeroDps, '30');
    assert.equal(d.serieDps, '1');
    assert.equal(d.competencia, '31/10/2026');
    assert.equal(d.dataEmissaoNfse, '03/11/2026 14:27:18');
    assert.equal(d.situacao, 'NFS-e Gerada');
    assert.equal(d.emitenteNfse, 'Prestador');
    assert.equal(d.homologacao, false);
  });

  it('prestador vem do <emit> da NFS-e e o regime do <regTrib> da DPS', () => {
    assert.equal(d.prestador.documento, '11.222.333/0001-81');
    assert.equal(d.prestador.nome, 'OFICINA EXEMPLO COMERCIO DE BICICLETAS LTDA');
    assert.equal(d.prestador.municipioUf, 'Matupá / MT');
    assert.equal(d.prestador.ibgeCep, '5105606 / 78.525-000');
    assert.equal(d.prestador.endereco, 'RUA 23, 3408, CENTRO');
    assert.match(d.simplesNacional, /ME\/EPP/);
    assert.match(d.regimeApuracaoSN, /federais e municipal pelo Simples Nacional/);
    assert.equal(d.optanteSimples, true);
  });

  it('tomador: CPF formatado, entidade XML decodificada, <end> sem confundir com <endNac>', () => {
    assert.equal(d.tomador?.documento, '529.982.247-25');
    assert.equal(d.tomador?.nome, 'Fulano de Tal & Cia');
    assert.equal(d.tomador?.endereco, 'AV. BRASIL, 100, JARDIM');
    assert.equal(d.tomador?.municipioUf, 'Matupá / MT');
    assert.equal(d.destinatario, undefined);
    assert.equal(d.destinatarioEhTomador, false);
    assert.equal(d.intermediario, undefined);
  });

  it('valores do ISSQN saem da NFS-e (alíquota aplicada pelo município), não da DPS', () => {
    assert.equal(d.servico.codigoTributacao, '14.01.01 / -');
    assert.equal(d.servico.localPrestacao, 'Matupá / MT / BR');
    assert.equal(d.servico.descricao, 'ALINHAMENTO DE GANCHEIRA');
    assert.match(d.servico.descricaoTributacao, /^Lubrificação, limpeza/);
    assert.equal(d.issqn.naoSujeito, false);
    assert.equal(d.issqn.tipoTributacao, 'Operação Tributável');
    assert.equal(d.issqn.aliquota, '3,00 %');
    assert.equal(d.issqn.baseCalculo, 'R$ 20,00');
    assert.equal(d.issqn.valor, 'R$ 0,60');
    assert.equal(d.issqn.retencao, 'Não Retido');
    assert.equal(d.totais.valorServico, 'R$ 20,00');
    assert.equal(d.totais.valorLiquido, 'R$ 20,00');
  });

  it('pTotTribSN vira "Alíquota no Simples Nacional" na linha da Lei 12.741 (nota 12)', () => {
    assert.equal(
      d.totaisTributos,
      'Totais Aproximados dos Tributos cfe. Lei nº 12.741/2012: Alíquota no Simples Nacional: 18,00 %'
    );
    assert.equal(d.informacoesComplementares, '');
  });

  it('competência até 2026 imprime a linha de PIS/COFINS (nota 7)', () => {
    assert.equal(d.federal.exibirPisCofins, true);
  });

  it('homologação: tpAmb=2', () => {
    assert.equal(parseNFSeXml(xml.replace('<tpAmb>1</tpAmb>', '<tpAmb>2</tpAmb>')).homologacao, true);
  });

  it('sem tomador na DPS: tomador undefined', () => {
    assert.equal(parseNFSeXml(xml.replace(/<toma>[\s\S]*?<\/toma>/, '')).tomador, undefined);
  });

  it('sem grupo tribMun: operação não sujeita ao ISSQN (nota 4)', () => {
    assert.equal(parseNFSeXml(xml.replace(/<tribMun>[\s\S]*?<\/tribMun>/, '')).issqn.naoSujeito, true);
  });

  it('item 99 da tributação nacional: cabeçalho sem município', () => {
    assert.equal(
      parseNFSeXml(xml.replace('<cTribNac>140101</cTribNac>', '<cTribNac>990201</cTribNac>')).municipioEmissor,
      ''
    );
  });

  it('não optante: sem bloco do Simples Nacional (item 2.3.3)', () => {
    assert.equal(
      parseNFSeXml(xml.replace('<opSimpNac>3</opSimpNac>', '<opSimpNac>1</opSimpNac>')).optanteSimples,
      false
    );
  });

  it('rejeita XML sem infNFSe', () => {
    assert.throws(() => parseNFSeXml('<DPS/>'), /infNFSe/);
  });

  it('rejeita chave fora do formato de 50 posições', () => {
    assert.throws(() => parseNFSeXml(xml.replace(`NFS${CHAVE}`, `NFS${CHAVE.slice(1)}`)), /chave de acesso/);
  });
});

describe('parseNFSeXml (leiaute 1.02 / NT 009)', () => {
  const d = parseNFSeXml(xml102);

  it('aceita chave e CNPJ alfanuméricos', () => {
    assert.equal(d.chaveAcesso, CHAVE_102);
    assert.equal(d.prestador.documento, '12.ABC.345/01DE-35');
    assert.equal(d.tomador?.documento, '11.222.333/0001-81');
  });

  it('lê finNFSe, indDest e CST/cClassTrib nas posições novas', () => {
    assert.equal(d.finalidade, 'NFS-e regular');
    assert.equal(d.destinatario, undefined);
    assert.equal(d.destinatarioEhTomador, true);
    assert.equal(d.ibsCbs.cstClassTrib, '000 / 000001');
    assert.equal(d.ibsCbs.indicadorOperacao, '100301 / 5103403 / Cuiabá / MT');
  });

  it('UF sai do código IBGE, mesmo fora da UF do emitente', () => {
    assert.equal(d.tomador?.ibgeCep, '3550308 / 01.001-000');
    assert.equal(d.tomador?.municipioUf, '-'); // o XML não traz o nome de São Paulo
    assert.equal(d.servico.localPrestacao, 'Cuiabá / MT / BR');
    assert.equal(d.servico.codigoNbs, '1.1501.30.00');
    assert.equal(d.issqn.municipioIncidencia, 'Cuiabá / MT / BR');
    const sp = parseNFSeXml(
      xml102
        .replace('<cLocIncid>5103403</cLocIncid>', '<cLocIncid>3550308</cLocIncid>')
        .replace('<xLocIncid>Cuiabá</xLocIncid>', '<xLocIncid>São Paulo</xLocIncid>')
    );
    assert.equal(sp.issqn.municipioIncidencia, 'São Paulo / SP / BR');
  });

  it('campos do Simples Nacional para IBS/CBS', () => {
    assert.equal(d.optanteSimples, true);
    assert.equal(d.regimeApuracaoIbsCbsSN, 'IBS e CBS apurados pelo SN');
    assert.match(d.servico.atividadeSimples, /^Prestação de serviços, cessão de direitos/);
    assert.deepEqual(d.simples, {
      receitaBruta: 'R$ 950,00',
      aliquotaIbs: '0,05 %',
      valorIbs: 'R$ 0,48',
      aliquotaCbs: '0,40 %',
      valorCbs: 'R$ 3,80'
    });
  });

  it('PIS/COFINS retidos: somam nas contribuições retidas e zeram o débito próprio', () => {
    assert.equal(d.federal.contribuicoesSociais, 'R$ 46,50');
    assert.equal(d.federal.pis, 'R$ 0,00');
    assert.equal(d.federal.cofins, 'R$ 0,00');
    assert.equal(d.federal.descricaoContribuicoes, 'PIS/COFINS Retidos');
  });

  it('PIS/COFINS não retidos: débito próprio com o valor do XML', () => {
    const n = parseNFSeXml(xml102.replace('<tpRetPisCofins>1</tpRetPisCofins>', '<tpRetPisCofins>2</tpRetPisCofins>'));
    assert.equal(n.federal.contribuicoesSociais, 'R$ 10,00');
    assert.equal(n.federal.pis, 'R$ 6,50');
  });

  it('competência em 2027 não imprime a linha de PIS/COFINS (nota 7)', () => {
    assert.equal(d.federal.exibirPisCofins, false);
  });

  it('ISSQN: suspensão da exigibilidade e desconto incondicionado', () => {
    assert.equal(d.issqn.suspensao, 'Exigibilidade Suspensa por Processo Administrativo');
    assert.equal(d.issqn.processoSuspensao, '000000000000000000002026000123');
    assert.equal(d.issqn.regimeEspecial, 'Nenhum');
    assert.equal(d.issqn.descontoIncondicionado, 'R$ 50,00');
  });

  it('IBS/CBS: ajustes da BC = vServ − vBC e reduções de UF / Mun / CBS', () => {
    assert.equal(d.ibsCbs.exclusoesReducoes, 'R$ 120,00');
    assert.equal(d.ibsCbs.reducaoAliquotas, '- / - / -');
    assert.equal(d.ibsCbs.aliquotasIbs, '0,10 % / 0,00 %');
    assert.equal(d.totais.totalIbsCbs, 'R$ 8,80');
    assert.equal(d.totais.valorLiquidoComIbsCbs, 'R$ 912,30');
  });

  it('informações complementares: separadas por " | ", xInfComp por último', () => {
    assert.equal(
      d.informacoesComplementares,
      'NFS-e Subst.: 51056062212ABC34501DE350000000000041270100001B2C34 | Núm. Ped.: PED-77 | Item Ped.: 1, 2 | ' +
        'Inf. A. T. Mun.: Inscrito no programa municipal X | Pagamento via boleto em 30 dias'
    );
    assert.match(d.totaisTributos, /Alíquota no Simples Nacional: 6,00 %$/);
  });
});

describe('GerarDanfseUseCase', () => {
  it('gera um PDF A4 de uma página', async () => {
    const pdf = await new GerarDanfseUseCase().execute(xml);
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    const s = pdf.toString('latin1');
    assert.equal((s.match(/\/Type \/Page\b/g) ?? []).length, 1);
    assert.match(s, /\/MediaBox \[0 0 595\.28 841\.89\]/);
  });

  it('cabeçalho "DANFSe v2.1"; produção sem o aviso de homologação', async () => {
    const texto = textoDoPdf(await new GerarDanfseUseCase().execute(xml));
    assert.ok(texto.includes('DANFSe v2.1'));
    assert.ok(!texto.some((l) => l.includes('SEM VALIDADE')));
    assert.ok(texto.includes('DESTINATÁRIO DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e'));
    assert.ok(texto.includes('SIMPLES NACIONAL'));
  });

  it('homologação: "NFS-e SEM VALIDADE JURÍDICA" no cabeçalho', async () => {
    const pdf = await new GerarDanfseUseCase().execute(xml.replace('<tpAmb>1</tpAmb>', '<tpAmb>2</tpAmb>'));
    assert.ok(textoDoPdf(pdf).includes('NFS-e SEM VALIDADE JURÍDICA'));
  });

  it('leiaute 1.02: destinatário = tomador, sem linha de PIS/COFINS, com o canhoto', async () => {
    const texto = textoDoPdf(await new GerarDanfseUseCase().execute(xml102));
    assert.ok(texto.includes('O DESTINATÁRIO É O PRÓPRIO TOMADOR/ADQUIRENTE DA OPERAÇÃO'));
    assert.ok(!texto.some((l) => l.startsWith('PIS - Débito')));
    assert.ok(texto.includes('Código da Atividade do Simples Nacional'));
    assert.ok(texto.includes(`42 / ${CHAVE_102}`));
  });

  it('não optante: bloco SIMPLES NACIONAL suprimido; sem tribMun: aviso do ISSQN', async () => {
    const semSn = xml
      .replace('<opSimpNac>3</opSimpNac>', '<opSimpNac>1</opSimpNac>')
      .replace(/<tribMun>[\s\S]*?<\/tribMun>/, '');
    const texto = textoDoPdf(await new GerarDanfseUseCase().execute(semSn));
    assert.ok(!texto.includes('SIMPLES NACIONAL'));
    assert.ok(texto.includes('TRIBUTAÇÃO MUNICIPAL (ISSQN) - OPERAÇÃO NÃO SUJEITA AO ISSQN'));
  });

  it("marcas d'água CANCELADA e SUBSTITUÍDA; canhoto opcional", async () => {
    const texto = textoDoPdf(
      await new GerarDanfseUseCase().execute(xml, {
        cancelada: true,
        substituida: true,
        canhoto: false
      })
    );
    assert.ok(texto.includes('CANCELADA'));
    assert.ok(texto.includes('SUBSTITUÍDA'));
    assert.ok(!texto.includes('IDENTIFICAÇÃO E ASSINATURA'));
  });

  it('rejeita o que não é XML de NFS-e', async () => {
    await assert.rejects(() => new GerarDanfseUseCase().execute('<NFe/>'), /infNFSe/);
  });
});
