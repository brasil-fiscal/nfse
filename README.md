# @brasil-fiscal/nfse

Lib open-source em TypeScript para emissao de **NFSe (Nota Fiscal de Servico Eletronica)** no Brasil. Padrao Nacional (ADN / SEFIN Nacional). Parte do ecossistema [`@brasil-fiscal`](https://github.com/brasil-fiscal).

> **Status: Beta.** Emissao, consulta, cancelamento e geracao do DANFSe implementados e cobertos por testes. Os detalhes de leiaute (formato exato de alguns campos e do Id do evento) devem ser validados contra o ambiente de producao restrita do ADN antes do uso em producao.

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
  leiaute: '1.01'               // '1.01' (padrao) | '1.02' (NT 009)
});
```

#### Leiaute 1.01 x 1.02

Em producao a Sefin Nacional roda os dois leiautes em paralelo, em bases diferentes: **1.01** em `/SefinNacional` e **1.02** (NT SE/CGNFS-e 009) em `/v2`. A producao restrita tem um endpoint so. Com `leiaute: '1.02'` a lib:

- envia DPS e pedido de evento com `versao="1.02"` para a base `/v2` (em producao);
- aceita **CNPJ alfanumerico** no prestador, no tomador e no autor do evento, e chave de acesso alfanumerica (substituicao e cancelamento);
- move `finNFSe` e `indDest` para `infDPS` (obrigatorios; sem `ibsCbs` vao como `0`) e grava CST/cClassTrib direto em `IBSCBS/valores/trib`.

O padrao continua `1.01` para nao mudar quem ja emite. Os XSDs oficiais das duas versoes estao em `schemas/`.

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
| `DPSProps` | Declaracao de Prestacao de Servicos: serie, numero, competencia, prestador, tomador, servico, valores |
| `PrestadorDPS` | Prestador (CNPJ/CPF, inscricao municipal, regime do Simples) |
| `TomadorDPS` | Tomador (CNPJ/CPF, nome, contato) |
| `ServicoDPS` | Servico (municipio de prestacao, codigo de tributacao nacional, descricao) |
| `ValoresDPS` | Valores e tributacao do ISSQN |
| `CancelamentoInput` | Dados do evento de cancelamento |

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
