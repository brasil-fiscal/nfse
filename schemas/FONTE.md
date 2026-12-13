# Schemas oficiais NFS-e Nacional (SEFIN/ADN)

Fonte: https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual
Pacote: NFSe-ESQUEMAS_XSD-v1.01-20260209.zip (baixado 2026-07-29)

Pacote: esquemas-xsd-v1.02-20261208.zip (baixado 2026-12-12, sha1 7baea86f7a6eb98e6f125c3730ca6e4088ae3135)

- `1.02/` — layout da NT SE/CGNFS-e 009 v1.02 (endpoints `/v2` da Sefin Nacional e do ADN, em paralelo ao 1.01): CNPJ e chave alfanuméricos, `finNFSe`/`indDest`/`dest` em `infDPS`, CST/cClassTrib direto em `IBSCBS/valores/trib`, `vAjusteBC` no lugar de `vDedRed`/`gReeRepRes`. Ainda **não** traz os campos do Simples Nacional da NT 009 item 2.4 (`regApIBSCBSSN`, `cAtvSN`, `vReceitaBrutaSN`, `gTribSN`). A emissão usa 1.01 por padrão e 1.02 com `leiaute: '1.02'` no `NFSeCore`; o DANFSe lê os dois.
- `1.01/` — layout com Reforma Tributária (IBS/CBS): grupo `trib` = tribMun + tribFed + IBSCBS + totTrib (tiposComplexos_v1.01.xsd). Ref. NT SE/CGNFS-e nº 007/2026 (LeiautesRN_RTC_IBSCBS V1.03.00).
- `1.00/` — layout anterior (pré-reforma).

Referência de bibliotecas fiscais: https://github.com/nfephp-org (sped-nfe tem o RTC IBS/CBS compartilhado; NFS-e nacional não tem lib no nfephp — schema só no gov.br).

## Implementado
- Grupo IBSCBS no DPS (filho de infDPS, apos <valores>) — tributacao integral: finNFSe/cIndOp/indDest + valores/trib/gIBSCBS(CST,cClassTrib). NT 007/2026, validado contra 1.01.
