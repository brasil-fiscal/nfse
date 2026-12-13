import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DefaultNFSeXmlBuilder } from '../src/infra/xml/NFSeXmlBuilder';
import type { DPSProps } from '../src/domain/dps';
import type { LeiauteNFSe } from '../src/shared/constants/adn-urls';

// DPS com todos os grupos opcionais do XSD, validada contra o XSD oficial de cada leiaute.
// Os choices do XSD (obra, evento, ajuste, totTrib, BM, identificação) são cobertos por duas variantes.

const temXmllint = !spawnSync('xmllint', ['--version']).error;

function xsdErros(xml: string, leiaute: LeiauteNFSe): string[] {
  const file = join(mkdtempSync(join(tmpdir(), 'dps-completa-')), 'dps.xml');
  writeFileSync(file, xml);
  const xsd = join(__dirname, '..', 'schemas', leiaute, `DPS_v${leiaute}.xsd`);
  const r = spawnSync('xmllint', ['--noout', '--schema', xsd, file], { encoding: 'utf-8' });
  return r.stderr.split('\n').filter((l) => l.includes('validity error') && !l.includes("pattern '^"));
}

const endereco = {
  logradouro: 'Rua das Flores',
  numero: '100',
  complemento: 'Sala 1',
  bairro: 'Centro',
  codigoMunicipio: '5105606',
  cep: '78525-000'
};

/** Grupos que existem nos dois leiautes. */
const comum: DPSProps = {
  ambiente: 2,
  dataEmissao: new Date('2027-01-20T13:14:00Z'),
  serie: 1,
  numero: 7,
  competencia: '2027-01-20',
  tipoEmitente: 1,
  chaveNFSeRejeitada: '51056062211222333000181000000000000126113842445389',
  codigoMunicipioEmissor: '5105606',
  prestador: {
    cnpj: '11.222.333/0001-81',
    caepf: '12345678901234',
    inscricaoMunicipal: '998877',
    nome: 'Prestador Exemplo Ltda',
    endereco,
    telefone: '(66) 99999-0000',
    email: 'contato@prestador.exemplo',
    optanteSimplesNacional: 3,
    regimeApuracaoSN: 1,
    regimeEspecialTributacao: 9
  },
  tomador: { cpf: '529.982.247-25', inscricaoMunicipal: '123', nome: 'Fulano de Tal', endereco, telefone: '6633334444', email: 'f@x.com' },
  destinatario: { cnpj: '11222333000181', nome: 'Destinatario Exemplo', endereco, email: 'd@x.com' },
  intermediario: { cnpj: '11222333000181', caepf: '12345678901234', inscricaoMunicipal: '55', nome: 'Intermediario Exemplo', endereco },
  servico: {
    codigoMunicipioPrestacao: '5105606',
    codigoTributacaoNacional: '070201',
    codigoTributacaoMunicipal: '001',
    codigoNbs: '1.1501.30.00',
    codigoInterno: 'SKU123',
    descricao: 'Execucao de obra de construcao civil',
    obra: { inscricaoImobiliaria: 'INSC-1', codigoObra: 'OBRA-2027-01' },
    evento: { nome: 'Feira Exemplo', dataInicio: '2027-01-10', dataFim: '2027-01-12', identificacao: 'EVT-77' },
    informacoesComplementares: {
      documentoTecnico: 'ART-123',
      documentoReferencia: 'Contrato 45/2026',
      pedido: 'PED-1',
      itensPedido: ['1', '2'],
      texto: 'Observacao livre'
    }
  },
  valores: {
    valorServico: 1000,
    valorRecebido: 1000,
    descontoIncondicionado: 50,
    descontoCondicionado: 10,
    tributacaoISSQN: 1,
    exigibilidadeSuspensa: { tipo: 2, processo: '000000000000000000002026000123' },
    beneficioMunicipal: { numero: '51056060000001', valorReducao: 100 },
    retencaoISSQN: 2,
    aliquotaISSQN: 2.5,
    tributosFederais: {
      pisCofins: {
        cst: '01',
        baseCalculo: 950,
        aliquotaPis: 0.65,
        aliquotaCofins: 3,
        valorPis: 6.18,
        valorCofins: 28.5,
        tipoRetencao: 1
      },
      retencaoCP: 11,
      retencaoIRRF: 15,
      retencaoCSLL: 9.5
    },
    totalTributosValores: { federal: 100, estadual: 0, municipal: 25 }
  },
  ibsCbs: {
    finNFSe: '0',
    cIndOp: '100301',
    indDest: 1,
    cst: '000',
    cClassTrib: '000001',
    indicadorConsumidorFinal: 1,
    tipoOperacao: 1,
    referenciasNFSe: ['51056062211222333000181000000000000126113842445389'],
    tipoEnteGovernamental: 2,
    creditoPresumido: '01',
    tributacaoRegular: { cst: '000', cClassTrib: '000001' },
    diferimento: { percentualUF: 10, percentualMun: 10, percentualCBS: 10 }
  }
};

/** Variante B: os outros lados dos choices (exterior, NIF, endereço de obra, percentuais). */
function varianteB(base: DPSProps): DPSProps {
  return {
    ...base,
    tipoEmitente: 2,
    motivoEmissaoTomadorIntermediario: 1,
    tomador: {
      nif: 'US-123456',
      nome: 'Foreign Buyer Inc',
      endereco: {
        logradouro: 'Main St',
        numero: '1',
        bairro: 'Downtown',
        exterior: { codigoPais: 'US', codigoPostal: '10001', cidade: 'New York', estadoProvincia: 'NY' }
      }
    },
    destinatario: undefined,
    intermediario: { codigoNaoNIF: 1, nome: 'Agente sem NIF' },
    servico: {
      ...base.servico,
      codigoMunicipioPrestacao: undefined,
      codigoPaisPrestacao: 'US',
      obra: {
        endereco: {
          exterior: { codigoPostal: '10001', cidade: 'New York', estadoProvincia: 'NY' },
          logradouro: 'Main St',
          numero: '1',
          bairro: 'Downtown'
        }
      },
      evento: {
        nome: 'Congresso',
        dataInicio: '2027-02-01',
        dataFim: '2027-02-02',
        endereco: { cep: '78525000', logradouro: 'Av. Brasil', numero: '10', bairro: 'Centro' }
      }
    },
    valores: {
      ...base.valores,
      tributacaoISSQN: 3,
      paisResultado: 'US',
      exigibilidadeSuspensa: undefined,
      beneficioMunicipal: { numero: '51056060000001', percentualReducao: 10 },
      totalTributosValores: undefined,
      totalTributosPercentuais: { federal: 10, estadual: 0, municipal: 2.5 }
    }
  };
}

const comExt101 = {
  modoPrestacao: 1 as const,
  vinculo: 0 as const,
  moeda: '220',
  mecanismoApoioPrestador: '01',
  mecanismoApoioTomador: '01',
  movimentacaoTemporariaBens: 1 as const,
  enviarMdic: 0 as const,
  valorServicoMoeda: 180,
  numeroDI: 'DI123',
  numeroRE: 'RE456'
};

const comExt102 = {
  modoPrestacao: 5 as const,
  vinculo: 0 as const,
  moeda: '220',
  mecanismoApoioPrestador: '01',
  mecanismoApoioTomador: '01',
  movimentacaoTemporariaBens: 1 as const,
  enviarMdic: 1 as const,
  numeroFatura: '123',
  valorFatura: 180,
  numeroDUIMP: '26BR00000000001',
  numeroDUE: '26BR0000000001',
  numeroContratoCambio: '987654'
};

/** Grupos que só existem no 1.02. */
const so102: DPSProps = {
  ...comum,
  prestador: { ...comum.prestador, cnpj: '12.ABC.345/01DE-35' },
  servico: {
    ...comum.servico,
    comercioExterior: comExt102,
    evento: { ...comum.servico.evento!, codigoMunicipio: '5105606' }
  },
  valores: {
    ...comum.valores,
    ajusteBaseCalculo: {
      percentualISSQN: 10,
      documentos: [
        {
          tipo: 9,
          valorTotalDocumento: 300,
          valorAjusteAplicado: 100,
          dataEmissao: '2027-01-05',
          dataCompetencia: '2027-01-05',
          dfeNacional: { tipoChave: 1, chave: '51056062211222333000181000000000000126113842445389' },
          fornecedor: { cpf: '52998224725', nome: 'Profissional Parceiro' }
        },
        {
          tipo: 99,
          descricaoTipo: 'Outra deducao',
          valorTotalDocumento: 50,
          valorAjusteAplicado: 50,
          docFiscalOutro: { codigoMunicipio: '5105606', numero: '10', descricao: 'Nota municipal' }
        },
        { tipo: 2, valorTotalDocumento: 20, valorAjusteAplicado: 20, docOutro: { numero: 'R1', descricao: 'Recibo' } }
      ],
      valorIBSCBSComercioExterior: -15
    }
  },
  ibsCbs: {
    ...comum.ibsCbs!,
    imovel: {
      codigoMunicipio: '5105606',
      locacao: {
        percentualCopropriedade: 50,
        valorTotalOperacao: 2000,
        descontoIncondicionadoTotal: 10,
        descontoCondicionadoTotal: 5,
        vencimentoOriginal: '2027-02-10'
      },
      unidades: [
        { inscricaoImobiliaria: 'IMOB-1', cib: '12345678', ajustes: [{ tipo: '01', valor: 100 }] },
        { endereco: { cep: '78525000', logradouro: 'Rua A', numero: '2', bairro: 'Centro' } }
      ]
    },
    bensMoveis: [{ ncm: '8471.30.12', descricao: 'Notebook', quantidade: 2 }],
    condominios: {
      vencimentoOriginal: '2027-02-10',
      cobrancas: [{ tipo: '01', valor: 500, detalhes: [{ tipo: '001', valor: 300 }, { tipo: '002', valor: 200 }] }],
      descontos: [{ tipo: 1, descricao: 'Pontualidade', valor: 25 }]
    }
  }
};

const build = (leiaute: LeiauteNFSe, d: DPSProps) => new DefaultNFSeXmlBuilder({ leiaute }).build(d);

for (const [nome, leiaute, d] of [
  ['1.01 completa', '1.01', { ...comum, servico: { ...comum.servico, comercioExterior: comExt101 } }],
  ['1.01 variante B', '1.01', { ...varianteB(comum), ibsCbs: undefined, servico: { ...varianteB(comum).servico, comercioExterior: comExt101 } }],
  ['1.02 completa', '1.02', so102],
  ['1.02 variante B', '1.02', { ...varianteB(so102), servico: { ...varianteB(so102).servico, comercioExterior: comExt102 } }],
  ['1.02 com ajuste em valor', '1.02', { ...so102, valores: { ...so102.valores, ajusteBaseCalculo: { valorISSQN: 80 } } }]
] as [string, LeiauteNFSe, DPSProps][]) {
  test(`DPS ${nome} valida no XSD oficial`, (t) => {
    const xml = build(leiaute, d);
    if (!temXmllint) return t.skip('xmllint indisponível');
    assert.deepEqual(xsdErros(xml, leiaute), []);
  });
}

test('1.02: dest e indDest em infDPS; 1.01: dentro do IBSCBS', () => {
  const x102 = build('1.02', so102);
  assert.ok(x102.indexOf('</toma>') < x102.indexOf('<indDest>1</indDest><dest>'));
  assert.ok(x102.indexOf('</dest>') < x102.indexOf('<interm>'));
  const x101 = build('1.01', comum);
  assert.match(x101, /<tpEnteGov>2<\/tpEnteGov><indDest>1<\/indDest><dest><CNPJ>11222333000181<\/CNPJ>/);
  assert.ok(x101.indexOf('</IBSCBS>') > x101.indexOf('</dest>'));
});

test('1.02 sem ibsCbs: indDest=1 quando há destinatário', () => {
  assert.match(build('1.02', { ...so102, ibsCbs: undefined }), /<indDest>1<\/indDest><dest>/);
});

test('mapeamento: descontos, BM, PIS/COFINS, totais e infoCompl', () => {
  const xml = build('1.02', so102);
  assert.match(xml, /<vServPrest><vReceb>1000\.00<\/vReceb><vServ>1000\.00<\/vServ><\/vServPrest>/);
  assert.match(xml, /<vDescCondIncond><vDescIncond>50\.00<\/vDescIncond><vDescCond>10\.00<\/vDescCond><\/vDescCondIncond>/);
  assert.match(xml, /<BM><nBM>51056060000001<\/nBM><vRedBCBM>100\.00<\/vRedBCBM><\/BM><tpRetISSQN>2<\/tpRetISSQN><pAliq>2\.50<\/pAliq>/);
  assert.match(xml, /<piscofins><CST>01<\/CST><vBCPisCofins>950\.00<\/vBCPisCofins>.*<tpRetPisCofins>1<\/tpRetPisCofins><\/piscofins>/);
  assert.match(xml, /<vTotTrib><vTotTribFed>100\.00<\/vTotTribFed><vTotTribEst>0\.00<\/vTotTribEst><vTotTribMun>25\.00<\/vTotTribMun><\/vTotTrib>/);
  assert.match(xml, /<gItemPed><xItemPed>1<\/xItemPed><xItemPed>2<\/xItemPed><\/gItemPed><xInfComp>Observacao livre<\/xInfComp>/);
  assert.match(xml, /<vAjusteBCIBSCBSComExt>-15\.00<\/vAjusteBCIBSCBSComExt>/);
  assert.match(xml, /<cNBS>115013000<\/cNBS>/);
  assert.match(xml, /<fone>66999990000<\/fone>/);
});

test('fornecedor do ajuste, município do evento, NIF e CAEPF de terceiros', () => {
  const xml = build('1.02', so102);
  assert.match(xml, /<fornec><CPF>52998224725<\/CPF><xNome>Profissional Parceiro<\/xNome><\/fornec>/);
  assert.match(xml, /<dtFim>2027-01-12<\/dtFim><cMun>5105606<\/cMun><idAtvEvt>EVT-77<\/idAtvEvt>/);
  assert.match(xml, /<interm><CNPJ>11222333000181<\/CNPJ><CAEPF>12345678901234<\/CAEPF><IM>55<\/IM>/);
  const b = build('1.02', { ...varianteB(so102), servico: { ...varianteB(so102).servico, comercioExterior: comExt102 } });
  assert.match(b, /<toma><NIF>US-123456<\/NIF><xNome>Foreign Buyer Inc<\/xNome><end><endExt><cPais>US<\/cPais>/);
  assert.match(b, /<interm><cNaoNIF>1<\/cNaoNIF>/);
});

test('cServ: xDescServ antes do cNBS no 1.01 e no fim no 1.02', () => {
  assert.match(build('1.01', comum), /<cTribMun>001<\/cTribMun><xDescServ>[^<]+<\/xDescServ><cNBS>/);
  assert.match(build('1.02', so102), /<cIntContrib>SKU123<\/cIntContrib><xDescServ>/);
});

test('grupos só do 1.02 usados no 1.01: erro claro', () => {
  const casos: [string, DPSProps][] = [
    ['valores.ajusteBaseCalculo', { ...comum, valores: so102.valores }],
    ['ibsCbs.imovel', { ...comum, ibsCbs: { ...comum.ibsCbs!, imovel: so102.ibsCbs!.imovel } }],
    ['ibsCbs.bensMoveis', { ...comum, ibsCbs: { ...comum.ibsCbs!, bensMoveis: so102.ibsCbs!.bensMoveis } }],
    ['ibsCbs.condominios', { ...comum, ibsCbs: { ...comum.ibsCbs!, condominios: so102.ibsCbs!.condominios } }],
    ['servico.evento.codigoMunicipio', { ...comum, servico: so102.servico }],
    ['servico.comercioExterior.numeroFatura', { ...comum, servico: { ...comum.servico, comercioExterior: { ...comExt101, numeroFatura: '1' } } }]
  ];
  for (const [campo, d] of casos) {
    assert.throws(() => build('1.01', d), new RegExp(`${campo.replace(/\./g, '\\.')} só existe no leiaute 1\\.02`), campo);
  }
});

test('campos só do 1.01 no 1.02 e obrigatórios por leiaute', () => {
  assert.throws(
    () => build('1.02', { ...so102, servico: { ...so102.servico, comercioExterior: comExt101 } }),
    /valorServicoMoeda só existe no leiaute 1\.01/
  );
  assert.throws(
    () => build('1.01', { ...comum, servico: { ...comum.servico, comercioExterior: { ...comExt101, valorServicoMoeda: undefined } } }),
    /valorServicoMoeda é obrigatório no leiaute 1\.01/
  );
  assert.throws(() => build('1.01', { ...comum, ibsCbs: undefined }), /dest\) fica dentro do grupo IBSCBS/);
  assert.throws(() => build('1.01', { ...comum, ibsCbs: { ...comum.ibsCbs!, cIndOp: undefined } }), /cIndOp é obrigatório/);
});

test('totTrib e ajuste: formas exclusivas', () => {
  assert.throws(
    () => build('1.02', { ...so102, valores: { ...so102.valores, percentualTotalTributosSN: 6 } }),
    /informe só um entre percentualTotalTributosSN/
  );
  assert.throws(
    () => build('1.02', { ...so102, valores: { ...so102.valores, ajusteBaseCalculo: { percentualISSQN: 1, valorISSQN: 1 } } }),
    /percentualISSQN ou valorISSQN/
  );
});
