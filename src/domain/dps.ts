export type DPSAmbiente = 1 | 2; // 1=Produção, 2=Homologação (tpAmb)

/** Data no formato AAAA-MM-DD (TSData). */
export type DataDPS = string;

// ── identificação e endereço ──

/**
 * Identificação de pessoa (choice do XSD): informe só um. CNPJ pode ser
 * alfanumérico no leiaute 1.02. `codigoNaoNIF` (cNaoNIF) é o motivo de não
 * informar o NIF de estrangeiro: 0=não informado na nota de origem,
 * 1=dispensado do NIF, 2=não exigência do NIF.
 */
export type IdentificacaoDPS = {
  readonly cnpj?: string;
  readonly cpf?: string;
  readonly nif?: string; // NIF de estrangeiro
  readonly codigoNaoNIF?: 0 | 1 | 2; // cNaoNIF
};

/** endExt: endereço no exterior, no lugar de endNac. */
export type EnderecoExteriorDPS = {
  readonly codigoPais: string; // cPais (ISO 3166-1 alfa-2, ex.: 'US')
  readonly codigoPostal: string; // cEndPost
  readonly cidade: string; // xCidade
  readonly estadoProvincia: string; // xEstProvReg
};

/**
 * end (TCEndereco). xLgr, nro e xBairro são obrigatórios no XSD: sem
 * logradouro ou bairro o grupo é omitido; sem número vai "S/N". endNac só sai
 * com IBGE (7 díg.) e CEP (8 díg.) válidos; com `exterior`, sai endExt.
 */
export type EnderecoDPS = {
  readonly logradouro?: string; // xLgr
  readonly numero?: string; // nro
  readonly complemento?: string; // xCpl
  readonly bairro?: string; // xBairro
  readonly codigoMunicipio?: string; // endNac.cMun (IBGE)
  readonly cep?: string; // endNac.CEP
  readonly exterior?: EnderecoExteriorDPS; // endExt
};

/** @deprecated use EnderecoDPS (mesmo formato). */
export type EnderecoTomadorDPS = EnderecoDPS;

/** Endereço de obra/evento/imóvel: CEP nacional ou endExt (sem país e sem IBGE). */
export type EnderecoSimplesDPS = {
  readonly cep?: string; // CEP
  readonly exterior?: Omit<EnderecoExteriorDPS, 'codigoPais'>; // endExt
  readonly logradouro: string; // xLgr
  readonly numero: string; // nro
  readonly complemento?: string; // xCpl
  readonly bairro: string; // xBairro
};

/** Pessoa da DPS (TCInfoPessoa): tomador, intermediário, fornecedor. */
export type PessoaDPS = IdentificacaoDPS & {
  readonly caepf?: string; // CAEPF (14 díg.)
  readonly inscricaoMunicipal?: string; // IM
  readonly nome?: string; // xNome
  readonly endereco?: EnderecoDPS; // end
  readonly telefone?: string; // fone
  readonly email?: string; // email
};

// ── participantes ──

export type PrestadorDPS = IdentificacaoDPS & {
  readonly caepf?: string; // CAEPF
  readonly inscricaoMunicipal?: string; // IM
  readonly nome?: string; // xNome
  readonly endereco?: EnderecoDPS; // end
  readonly telefone?: string; // fone
  readonly email?: string; // email
  readonly optanteSimplesNacional?: 1 | 2 | 3; // regTrib.opSimpNac (1=Não, 2=MEI, 3=ME/EPP) — default 1
  readonly regimeApuracaoSN?: 1 | 2 | 3; // regTrib.regApTribSN (opcional, só opSimpNac=3)
  readonly regimeEspecialTributacao?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 9; // regTrib.regEspTrib (default 0=Nenhum)
};

export type TomadorDPS = PessoaDPS;

export type IntermediarioDPS = PessoaDPS;

/**
 * Destinatário da operação (dest), quando não é o próprio tomador. No 1.01
 * fica dentro do grupo IBSCBS (exige `ibsCbs`); no 1.02 vai direto em infDPS.
 */
export type DestinatarioDPS = IdentificacaoDPS & {
  readonly nome: string; // xNome
  readonly endereco?: EnderecoDPS; // end
  readonly telefone?: string; // fone
  readonly email?: string; // email
};

// ── serviço ──

/** comExt: serviço de comércio exterior (importação/exportação). */
export type ComercioExteriorDPS = {
  readonly modoPrestacao: 0 | 1 | 2 | 3 | 4 | 5; // mdPrestacao (5 só no 1.02)
  readonly vinculo: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 9; // vincPrest
  readonly moeda: string; // tpMoeda (código BACEN, 3 díg.)
  readonly mecanismoApoioPrestador: string; // mecAFComexP ('00'..'08')
  readonly mecanismoApoioTomador: string; // mecAFComexT ('00'..'26')
  readonly movimentacaoTemporariaBens: 0 | 1 | 2 | 3; // movTempBens
  readonly enviarMdic: 0 | 1; // mdic
  /** vServMoeda: valor na moeda estrangeira — obrigatório no 1.01, não existe no 1.02. */
  readonly valorServicoMoeda?: number;
  readonly numeroDI?: string; // nDI — só 1.01
  readonly numeroRE?: string; // nRE — só 1.01
  readonly numeroFatura?: string; // nFatura — só 1.02
  readonly valorFatura?: number; // vFatura — só 1.02
  readonly numeroDUIMP?: string; // nDUIMP — só 1.02
  readonly numeroDUE?: string; // nDUE — só 1.02
  readonly numeroContratoCambio?: string; // nContCambio — só 1.02
};

/** obra: informe um entre `codigoObra`, `cib` e `endereco`. */
export type ObraDPS = {
  readonly inscricaoImobiliaria?: string; // inscImobFisc
  readonly codigoObra?: string; // cObra
  readonly cib?: string; // cCIB (8)
  readonly endereco?: EnderecoSimplesDPS; // end
};

/** atvEvento: informe `identificacao` ou `endereco`. */
export type EventoDPS = {
  readonly nome: string; // xNome
  readonly dataInicio: DataDPS; // dtIni
  readonly dataFim: DataDPS; // dtFim
  readonly codigoMunicipio?: string; // cMun — só 1.02
  readonly identificacao?: string; // idAtvEvt
  readonly endereco?: EnderecoSimplesDPS; // end
};

export type InformacoesComplementaresDPS = {
  readonly documentoTecnico?: string; // idDocTec
  readonly documentoReferencia?: string; // docRef
  readonly pedido?: string; // xPed
  readonly itensPedido?: readonly string[]; // gItemPed/xItemPed
  readonly texto?: string; // xInfComp
};

export type ServicoDPS = {
  /** cLocPrestacao (IBGE). Informe este ou `codigoPaisPrestacao`. */
  readonly codigoMunicipioPrestacao?: string;
  readonly codigoPaisPrestacao?: string; // locPrest.cPaisPrestacao (serviço no exterior)
  readonly codigoTributacaoNacional: string; // cServ.cTribNac
  readonly codigoTributacaoMunicipal?: string; // cServ.cTribMun (3 díg.)
  readonly codigoNbs?: string; // cServ.cNBS (9 díg.)
  readonly codigoInterno?: string; // cServ.cIntContrib
  readonly descricao: string; // cServ.xDescServ
  readonly comercioExterior?: ComercioExteriorDPS; // comExt
  readonly obra?: ObraDPS; // obra
  readonly evento?: EventoDPS; // atvEvento
  readonly informacoesComplementares?: InformacoesComplementaresDPS; // infoCompl
};

// ── valores ──

/** Documento usado para ajustar a base de cálculo (docAjusteBC) — leiaute 1.02. */
export type DocumentoAjusteBCDPS = {
  readonly tipo: 2 | 5 | 6 | 7 | 8 | 9 | 99 | 101 | 102 | 103 | 104 | 105 | 199; // tpAjusteBC
  readonly descricaoTipo?: string; // xTpAjusteBC (tipos 99 e 199)
  readonly valorTotalDocumento: number; // vTotDoc
  readonly valorAjusteAplicado: number; // vAjusteAplic
  readonly dataEmissao?: DataDPS; // dtEmiDoc
  readonly dataCompetencia?: DataDPS; // dtCompDoc
  /** Informe um: DF-e nacional, outro documento fiscal ou documento não fiscal. */
  readonly dfeNacional?: { readonly tipoChave: 1 | 2 | 3 | 9; readonly descricaoTipoChave?: string; readonly chave: string };
  readonly docFiscalOutro?: { readonly codigoMunicipio: string; readonly numero: string; readonly descricao: string };
  readonly docOutro?: { readonly numero: string; readonly descricao: string };
  readonly fornecedor?: PessoaDPS; // fornec
};

/** vAjusteBC (NT 009, item 2.3): substitui vDedRed/gReeRepRes — leiaute 1.02. */
export type AjusteBaseCalculoDPS = {
  readonly percentualISSQN?: number; // pAjusteBCISSQN
  readonly valorISSQN?: number; // vAjusteBCISSQN
  readonly documentos?: readonly DocumentoAjusteBCDPS[]; // documentos/docAjusteBC
  readonly valorIBSCBSComercioExterior?: number; // vAjusteBCIBSCBSComExt (pode ser negativo)
};

export type PisCofinsDPS = {
  readonly cst: string; // CST ('00'..'99')
  readonly baseCalculo?: number; // vBCPisCofins
  readonly aliquotaPis?: number; // pAliqPis
  readonly aliquotaCofins?: number; // pAliqCofins
  readonly valorPis?: number; // vPis
  readonly valorCofins?: number; // vCofins
  readonly tipoRetencao?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9; // tpRetPisCofins
};

export type TributosFederaisDPS = {
  readonly pisCofins?: PisCofinsDPS; // piscofins
  readonly retencaoCP?: number; // vRetCP
  readonly retencaoIRRF?: number; // vRetIRRF
  readonly retencaoCSLL?: number; // vRetCSLL
};

export type ValoresDPS = {
  readonly valorServico: number; // valores.vServPrest.vServ
  readonly valorRecebido?: number; // vServPrest.vReceb (intermediário)
  readonly descontoIncondicionado?: number; // vDescCondIncond.vDescIncond
  readonly descontoCondicionado?: number; // vDescCondIncond.vDescCond
  readonly ajusteBaseCalculo?: AjusteBaseCalculoDPS; // vAjusteBC — só 1.02
  readonly tributacaoISSQN?: 1 | 2 | 3 | 4; // tribMun.tribISSQN (default 1)
  readonly paisResultado?: string; // tribMun.cPaisResult (exportação)
  readonly tipoImunidade?: 0 | 1 | 2 | 3 | 4 | 5; // tribMun.tpImunidade
  readonly exigibilidadeSuspensa?: { readonly tipo: 1 | 2; readonly processo: string }; // tribMun.exigSusp
  /** tribMun.BM: informe `valorReducao` ou `percentualReducao` (ou nenhum). */
  readonly beneficioMunicipal?: {
    readonly numero: string; // nBM (14 díg.)
    readonly valorReducao?: number; // vRedBCBM
    readonly percentualReducao?: number; // pRedBCBM
  };
  readonly retencaoISSQN?: 1 | 2 | 3; // tribMun.tpRetISSQN (default 1=Não retido)
  readonly aliquotaISSQN?: number; // tribMun.pAliq
  readonly tributosFederais?: TributosFederaisDPS; // tribFed
  /** totTrib: informe só um entre SN, valores e percentuais; sem nenhum → indTotTrib=0. */
  readonly percentualTotalTributosSN?: number; // pTotTribSN
  readonly totalTributosValores?: { readonly federal: number; readonly estadual: number; readonly municipal: number }; // vTotTrib
  readonly totalTributosPercentuais?: { readonly federal: number; readonly estadual: number; readonly municipal: number }; // pTotTrib
};

// ── IBS/CBS ──

/** imovel no formato do leiaute 1.02 (locação e unidades imobiliárias). */
export type ImovelDPS = {
  readonly codigoMunicipio: string; // cMun
  readonly locacao?: {
    readonly percentualCopropriedade: number; // pCopropriedade
    readonly valorTotalOperacao: number; // vTotOper
    readonly descontoIncondicionadoTotal?: number; // vDescIncondTot
    readonly descontoCondicionadoTotal?: number; // vDescCondTot
    readonly vencimentoOriginal?: DataDPS; // dVencOrig
  };
  readonly unidades?: readonly {
    readonly inscricaoImobiliaria?: string; // inscImobFisc
    readonly cib?: string; // cCIB — ou `endereco`
    readonly endereco?: {
      readonly cep: string;
      readonly logradouro: string;
      readonly numero: string;
      readonly complemento?: string;
      readonly bairro?: string;
    };
    readonly ajustes?: readonly { readonly tipo: string; readonly descricaoTipo?: string; readonly valor: number }[]; // gAjusteBCLocImoveis
  }[];
};

export type CondominiosDPS = {
  readonly vencimentoOriginal: DataDPS; // dVencOrig
  readonly cobrancas: readonly {
    readonly tipo: string; // tpCobranca ('01'..'05', '99')
    readonly descricaoTipo?: string;
    readonly valor: number;
    readonly detalhes?: readonly { readonly tipo: string; readonly descricaoTipo?: string; readonly valor: number }[]; // gDetCobranca
  }[];
  readonly descontos?: readonly { readonly tipo: 1 | 2; readonly descricao: string; readonly valor: number }[]; // gDesconto
};

/**
 * Grupo IBS/CBS da DPS (Reforma Tributária — NT 007/2026 e NT 009).
 * Declara a situação tributária e classificação da operação;
 * o ADN calcula os valores de IBS e CBS a partir desses indicadores.
 */
export type IBSCBSDps = {
  readonly finNFSe: string; // finalidade da NFS-e (TSRTCFinNFSe)
  readonly cIndOp?: string; // indicador de operação, 6 díg. — obrigatório no 1.01, opcional no 1.02
  readonly indDest: 0 | 1; // indicador do destinatário (TSRTCIndDest)
  readonly cst: string; // situação tributária, 3 díg. — '000' = integral
  readonly cClassTrib: string; // classificação tributária, 6 díg.
  readonly indicadorConsumidorFinal?: 0 | 1; // indFinal
  readonly tipoOperacao?: 1 | 2 | 3 | 4 | 5; // tpOper (operações com o poder público)
  readonly referenciasNFSe?: readonly string[]; // gRefNFSe/refNFSe
  readonly tipoEnteGovernamental?: 1 | 2 | 3 | 4; // tpEnteGov
  readonly imovel?: ImovelDPS; // imovel — só 1.02
  readonly bensMoveis?: readonly { readonly ncm: string; readonly descricao: string; readonly quantidade: number }[]; // só 1.02
  readonly condominios?: CondominiosDPS; // só 1.02
  readonly creditoPresumido?: string; // gIBSCBS.cCredPres (2 díg.)
  readonly tributacaoRegular?: { readonly cst: string; readonly cClassTrib: string }; // gIBSCBS.gTribRegular
  readonly diferimento?: { readonly percentualUF: number; readonly percentualMun: number; readonly percentualCBS: number }; // gIBSCBS.gDif
};

/**
 * Grupo `subst` do infDPS: presente apenas na NFS-e substituta. Ao receber uma
 * DPS com `chSubstda` preenchida, o ADN cancela a nota original e gera a substituta.
 */
export type SubstituicaoDPS = {
  readonly chaveSubstituida: string; // chSubstda — chave (50 posições) da NFS-e substituída
  readonly cMotivo?: number; // cMotivo — código do motivo da substituição
  readonly xMotivo?: string; // xMotivo — descrição do motivo
};

export type DPSProps = {
  readonly ambiente?: DPSAmbiente; // tpAmb (default preenchido pelo NFSeCore)
  readonly dataEmissao?: Date; // dhEmi (default: agora)
  readonly versaoAplicativo?: string; // verAplic (default '1.00')
  readonly serie: string | number; // serie
  readonly numero: string | number; // nDPS
  readonly competencia?: string; // dCompet YYYY-MM-DD (default: data de dhEmi)
  readonly tipoEmitente?: 1 | 2 | 3; // tpEmit (default 1)
  readonly motivoEmissaoTomadorIntermediario?: 1 | 2 | 3 | 4; // cMotivoEmisTI (tpEmit 2 ou 3)
  readonly chaveNFSeRejeitada?: string; // chNFSeRej
  readonly codigoMunicipioEmissor?: string; // cLocEmi (default: codigoMunicipio do NFSeCore)
  readonly substituicao?: SubstituicaoDPS; // grupo subst (somente NFS-e substituta)
  readonly prestador: PrestadorDPS;
  readonly tomador?: TomadorDPS;
  readonly destinatario?: DestinatarioDPS; // dest
  readonly intermediario?: IntermediarioDPS; // interm
  readonly servico: ServicoDPS;
  readonly valores: ValoresDPS;
  readonly ibsCbs?: IBSCBSDps; // grupo IBS/CBS (NT 007/2026 — Reforma Tributária)
};
