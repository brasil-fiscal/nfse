# @brasil-fiscal/nfse

Lib open-source em TypeScript para emissao de **NFSe (Nota Fiscal de Servico Eletronica)** no Brasil. Padrao Nacional (ADN / SEFIN Nacional). Parte do ecossistema [`@brasil-fiscal`](https://github.com/brasil-fiscal).

> **Status: Beta.** Emissao, substituicao, consulta, eventos do contribuinte (cancelamento, manifestacao e analise fiscal), distribuicao do ADN, parametros municipais, CNC e DANFSe implementados e cobertos por testes.
>
> **Verificado na producao restrita (12/2026):** eventos (cancelamento, confirmacao, rejeicao e analise fiscal) aceitos no schema e na assinatura nos leiautes 1.01 e 1.02; distribuicao por NSU, primeiro NSU, parametros municipais e CNC respondendo. A emissao de DPS 1.02 passou no schema mas foi barrada pela propria producao restrita ao checar a revogacao da cadeia ICP-Brasil (E0715, `RevocationStatusUnknown`); ainda falta uma NFS-e autorizada de ponta a ponta.

## O que eh a NFS-e Padrao Nacional?

A NFS-e Padrao Nacional eh o sistema unificado de notas fiscais de servico do Brasil, gerenciado pela Receita Federal atraves do portal [nfse.gov.br](https://www.nfse.gov.br). Diferente do modelo antigo (onde cada prefeitura tinha seu proprio sistema), o padrao nacional centraliza tudo em um unico ambiente:

- **Um unico webservice** — Ambiente de Dados Nacional (ADN) / SEFIN Nacional
- **Um unico layout** — leiaute DPS/NFS-e da RFB (namespace `http://www.sped.fazenda.gov.br/nfse`)
- **API REST** — JSON nas rotas; o documento fiscal (XML) trafega assinado, comprimido em GZip e codificado em Base64
- **Certificado digital A1** — mesmo certificado usado para NFe; conexao com mTLS

## Instalacao

```bash
npm install @brasil-fiscal/nfse
```

## Uso

```typescript
import { NFSeCore } from '@brasil-fiscal/nfse';
import { readFileSync, writeFileSync } from 'node:fs';

const nfse = NFSeCore.create({
  pfx: readFileSync('./certificado.pfx'),
  senha: 'senha-do-certificado',
  ambiente: 'homologacao',      // 'homologacao' (producao restrita) | 'producao'
  codigoMunicipio: '3106200',   // codigo IBGE do municipio emissor
  leiaute: '1.02'               // '1.01' | '1.02' (NT 009); padrao: 1.01 em producao, 1.02 em homologacao
});
```

#### Leiaute 1.01 x 1.02

Em producao a Sefin Nacional roda os dois leiautes em paralelo, em bases diferentes: **1.01** em `/SefinNacional` e **1.02** (NT SE/CGNFS-e 009) em `/v2`. A producao restrita tem um endpoint so. Com `leiaute: '1.02'` a lib:

- envia DPS e pedido de evento com `versao="1.02"` para a base `/v2` (em producao);
- aceita **CNPJ alfanumerico** no prestador, no tomador e no autor do evento, e chave de acesso alfanumerica (substituicao e cancelamento);
- move `finNFSe` e `indDest` para `infDPS` (obrigatorios; sem `ibsCbs` vao como `0`) e grava CST/cClassTrib direto em `IBSCBS/valores/trib`.

Em producao o padrao continua `1.01` para nao mudar quem ja emite. Em **homologacao** o padrao e `1.02`: a producao restrita, que tem um endpoint so, passou a validar DPS e eventos contra o 1.02 e recusa `versao` 1.00/1.01 com E1235 (verificado em 12/2026). Pelo mesmo motivo, em homologacao os pedidos de evento vao sempre com `versao="1.02"`, mesmo com `leiaute: '1.01'`. Os XSDs oficiais das duas versoes estao em `schemas/`.

### Emitir

Monta a DPS, assina (XMLDSig SHA-256), comprime e envia ao ADN.

```typescript
const resultado = await nfse.emitir({
  serie: 1,
  numero: 1,
  prestador: {
    cnpj: '50516724000160',
    inscricaoMunicipal: '14701490012',
    optanteSimplesNacional: 3        // 1=Nao, 2=MEI, 3=ME/EPP
  },
  tomador: {
    cnpj: '19678493000141',
    nome: 'Cliente da Silva',
    email: 'cliente@exemplo.com'
  },
  servico: {
    codigoMunicipioPrestacao: '3106200',
    codigoTributacaoNacional: '010501',
    descricao: 'Assinatura de software (SaaS)'
  },
  valores: {
    valorServico: 169.0,
    tributacaoISSQN: 1,              // 1=Operacao tributavel
    percentualTotalTributosSN: 6.0
  }
});

console.log(resultado.autorizada);   // true
console.log(resultado.chaveAcesso);  // 50 posicoes geradas pelo ADN (alfanumericas no 1.02)
writeFileSync('./nfse.xml', resultado.xmlNfse);
```

`tpAmb` (ambiente) e `cLocEmi` (municipio emissor) sao preenchidos a partir da configuracao do `NFSeCore` quando omitidos.

### Consultar

```typescript
const consulta = await nfse.consultar(resultado.chaveAcesso);
if (consulta.encontrada) {
  console.log(consulta.xmlNfse);
}
// consulta.encontrada === false quando o ADN responde 404
```

### Cancelar

Registra o evento de cancelamento (e101101).

```typescript
const cancelamento = await nfse.cancelar({
  chaveAcesso: resultado.chaveAcesso,
  cMotivo: 1,                        // 1=Erro na emissao, 2=Servico nao prestado, 9=Outros
  xMotivo: 'Cancelamento por erro na emissao da nota',  // 15 a 255 caracteres
  autorCnpj: '50516724000160'
});
console.log(cancelamento.registrado); // true
```

### Manifestacao e analise fiscal (eventos)

```typescript
const base = { chaveAcesso, autorCnpj: '50516724000160' };

await nfse.confirmar({ ...base, papel: 'tomador' });           // e203202 (prestador e202201, intermediario e204203)
await nfse.rejeitar({ ...base, papel: 'tomador', cMotivo: 9,   // e203206 (prestador e202205, intermediario e204207)
  xMotivo: 'Valor diferente do contratado' });                 // xMotivo opcional; cMotivo 1 a 5 ou 9
await nfse.solicitarAnaliseCancelamento({ ...base, cMotivo: 2, // e101103: cancelamento fora do prazo
  xMotivo: 'Servico nao prestado, cancelamento fora do prazo' });
```

Os eventos de fisco/sistema (deferimento e indeferimento da analise, confirmacao tacita, anulacao da rejeicao, cancelamento/bloqueio por oficio) e o cancelamento por substituicao (gerado na `substituir`) nao sao enviados pelo contribuinte.

### NFS-e recebidas (distribuicao do ADN)

NFS-e e eventos em que a empresa e emitente, tomadora ou intermediaria, por NSU:

```typescript
let nsu = 0; // guarde o ultimo NSU entre execucoes
const lote = await nfse.distribuicaoPorNsu(nsu);
for (const doc of lote.documentos) {
  doc.tipoDocumento; // 'NFSE' | 'EVENTO' | ...
  doc.tipoEvento;    // 'CANCELAMENTO', 'CONFIRMACAO_TOMADOR'... (eventos)
  doc.xml;           // XML descomprimido
}
nsu = lote.ultimoNsu;

await nfse.distribuicaoPorNsu(0, { cnpjConsulta: '50516724000241' }); // filial (mesmo CNPJ base) ou com procuracao
await nfse.primeiroNsu('2026-12-01');                                 // comecar a partir de uma data
await nfse.distribuicaoEventos(chaveAcesso);                          // eventos de uma NFS-e
```

Sem `cnpjConsulta`/`cpfConsulta`, a lib consulta a inscricao do proprio certificado (a producao restrita responde REJEICAO sem erro ao pedido sem esse parametro). `lote.status` e `NENHUM_DOCUMENTO_LOCALIZADO` quando nao ha nada novo (HTTP 404 do ADN nao vira erro).

### Parametros municipais e cadastro (CNC)

```typescript
const p = nfse.parametrosMunicipais;
await p.convenio('5103403');                          // aderente ao ambiente/emissor nacional?
await p.servicos('5103403', new Date());              // servicos com aliquota
await p.aliquota('5103403', '010101', new Date());    // codigo: nacional (6) [+ municipal (3)] -> 01.01.01.000
await p.historicoAliquotas('5103403', '010101');
await p.regimesEspeciais('5103403', '010101', new Date());
await p.retencoes('5103403', new Date());
await p.excecoesRetencao('5103403', new Date());
await p.beneficio('5103403', numeroBeneficio, new Date());

await nfse.consultarCadastro({ inscricaoFederal: '50516724000160' }); // Cadastro Nacional de Contribuintes
```

Parametro nao cadastrado (ou municipio sem convenio ativo) volta com `encontrado: false` e a `mensagem` do ADN.

### DANFSe (PDF)

```typescript
// Pela chave: consulta o XML no ADN e gera o PDF localmente
const pdf = await nfse.danfse(resultado.chaveAcesso); // Buffer
writeFileSync('./danfse.pdf', pdf);

// Com o XML em maos (ex.: resultado.xmlNfse), sem chamar o ADN
const pdf2 = await nfse.danfseLocal(xmlNfse);

// Marcas d'agua e canhoto (opcional na NT 008)
const pdf3 = await nfse.danfseLocal(xmlNfse, { cancelada: true, substituida: false, canhoto: false });
```

> A API de DANFSe do ADN (`GET /danfse/{chave}`) foi descontinuada pela NT 008/2026: o PDF agora e sempre gerado pela lib (requer `pdfkit`; `qrcode` opcional). O **XML** e o documento legalmente valido; o PDF e apenas representacao.

O PDF segue o **DANFSe v2.1** da NT SE/CGNFS-e 008 v1.03 (02/12/2026) e le XML dos leiautes 1.01 e 1.02 (NT 009: chave e CNPJ alfanumericos). Inclui o bloco Simples Nacional (IBS/CBS), o aviso "NFS-e SEM VALIDADE JURIDICA" no cabecalho em homologacao, as supressoes permitidas (destinatario = tomador, nao sujeito ao ISSQN, nao optante) e a linha de PIS/COFINS so para competencia ate 2026. O DANFSe Especial (secao 3 da NT, novos fatos geradores) ainda nao e gerado.

## API

| Metodo | Descricao | Retorno |
|--------|-----------|---------|
| `NFSeCore.create(config)` | Cria a instancia com certificado, ambiente e municipio | `NFSeCore` |
| `emitir(dps)` | Emite a NFS-e a partir da DPS | `EmitirResult` |
| `consultar(chave)` | Consulta a NFS-e por chave de acesso (50 posicoes) | `ConsultarResult` |
| `cancelar(input)` | Registra o evento de cancelamento (e101101) | `CancelarResult` |
| `danfse(chave)` | Consulta o XML no ADN e gera o PDF do DANFSe | `Buffer` |
| `danfseLocal(xml)` | Gera o PDF do DANFSe a partir do XML, sem chamar o ADN | `Buffer` |

Respostas nao-2xx (fora 404 na consulta) lancam `NFSeRejectError` com `statusCode` e a lista de `erros` do ADN.

## Modelo de dados (DPS)

| Tipo | Descricao |
|------|-----------|
| `DPSProps` | Declaracao de Prestacao de Servicos: serie, numero, competencia, prestador, tomador, destinatario, intermediario, servico, valores, ibsCbs |
| `PrestadorDPS` | Prestador (CNPJ/CPF/NIF, CAEPF, IM, nome, endereco, contato, regime do Simples e regime especial) |
| `TomadorDPS` / `IntermediarioDPS` | Pessoa (CNPJ/CPF/NIF/cNaoNIF, CAEPF, IM, nome, endereco nacional ou no exterior, contato) |
| `DestinatarioDPS` | Destinatario da operacao, quando nao e o proprio tomador (`dest`) |
| `ServicoDPS` | Local (municipio ou pais), codigos nacional/municipal/NBS/interno, descricao, comercio exterior, obra, evento, informacoes complementares |
| `ValoresDPS` | Valor recebido, descontos, ajuste da base (1.02), ISSQN (imunidade, exigibilidade suspensa, beneficio municipal, aliquota), tributos federais (PIS/COFINS, retencoes) e totais da Lei 12.741 |
| `IBSCBSDps` | IBS/CBS: finalidade, indicadores, referencias, ente governamental, credito presumido, tributacao regular, diferimento, imovel/bens moveis/condominios (1.02) |
| `CancelamentoInput` | Dados do evento de cancelamento |

Todos os grupos do XSD oficial da DPS estao modelados e sao opcionais: quem nao preenche recebe o mesmo XML de antes. A DPS completa e validada nos testes contra os XSDs 1.01 e 1.02. Grupos que so existem em um leiaute (ex.: `ajusteBaseCalculo`, `imovel`, `bensMoveis`, `condominios` no 1.02; `valorServicoMoeda`, `numeroDI`, `numeroRE` do comercio exterior no 1.01) geram erro claro se usados no leiaute errado. Ainda nao modelados: `vDedRed` e `gReeRepRes` do 1.01 (substituidos por `vAjusteBC` no 1.02) e os campos da NT 009 que o XSD publicado ainda nao tem (Simples Nacional para IBS/CBS e notas de ajuste).

```typescript
await nfse.emitir({
  serie: 1,
  numero: 43,
  prestador: { cnpj: '12ABC34501DE35', inscricaoMunicipal: '998877', optanteSimplesNacional: 3 },
  tomador: { cnpj: '11222333000181', nome: 'Cliente S/A' },
  intermediario: { cpf: '52998224725', nome: 'Corretor' },
  servico: {
    codigoMunicipioPrestacao: '5105606',
    codigoTributacaoNacional: '070201',
    codigoNbs: '115013000',
    descricao: 'Execucao de obra',
    obra: { codigoObra: 'OBRA-2027-01' },
    informacoesComplementares: { pedido: 'PED-1', texto: 'Pagamento em 30 dias' }
  },
  valores: {
    valorServico: 1000,
    descontoIncondicionado: 50,
    ajusteBaseCalculo: { valorISSQN: 80 }, // so no leiaute 1.02
    tributosFederais: { retencaoIRRF: 15, pisCofins: { cst: '01', valorPis: 6.18, valorCofins: 28.5, tipoRetencao: 1 } },
    totalTributosValores: { federal: 100, estadual: 0, municipal: 25 }
  }
});
```

## Conceitos-chave

| Termo | Descricao |
|-------|-----------|
| **ADN** | Ambiente de Dados Nacional — webservice centralizado da NFS-e |
| **SEFIN Nacional** | API REST de emissao/consulta/eventos do padrao nacional |
| **DPS** | Declaracao de Prestacao de Servicos — documento enviado ao ADN para gerar a NFS-e |
| **DANFSe** | Documento Auxiliar da NFS-e — representacao em PDF |
| **e101101** | Evento de cancelamento da NFS-e |
| **ISS/ISSQN** | Imposto Sobre Servicos — tributo municipal |

## Dependencias

- [`@brasil-fiscal/core`](https://github.com/brasil-fiscal/core) — certificado digital, canonicalizacao/assinatura XML, helpers

## Ecossistema @brasil-fiscal

| Pacote | Status | Descricao |
|--------|--------|-----------|
| [@brasil-fiscal/core](https://github.com/brasil-fiscal/core) | Estavel | Infraestrutura compartilhada |
| [@brasil-fiscal/nfe](https://github.com/brasil-fiscal/nfe) | Estavel | NFe e NFC-e |
| **@brasil-fiscal/nfse** | Beta | NFSe (este pacote) |
| [@brasil-fiscal/cte](https://github.com/brasil-fiscal/cte) | Beta (0.x) | CT-e normal, modal rodoviario |
| [@brasil-fiscal/mdfe](https://github.com/brasil-fiscal/mdfe) | Em desenvolvimento | MDFe |

## Requisitos

- Node.js >= 18
- Certificado digital A1 (.pfx ou .p12)

## Contribuindo

Contribuicoes sao muito bem-vindas — em especial validacao do leiaute contra a producao restrita do ADN, substituicao de NFS-e, consulta de eventos e geracao local do DANFSe.

## Licenca

[MIT](LICENSE)
