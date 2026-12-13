export type DPSAmbiente = 1 | 2; // 1=Produção, 2=Homologação (tpAmb)

export type PrestadorDPS = {
  readonly cnpj?: string;
  readonly cpf?: string;
  readonly inscricaoMunicipal?: string;          // IM
  readonly optanteSimplesNacional?: 1 | 2 | 3;   // regTrib.opSimpNac (1=Não, 2=MEI, 3=ME/EPP) — default 1
  readonly regimeApuracaoSN?: 1 | 2 | 3;         // regTrib.regApTribSN (opcional, só opSimpNac=3)
  readonly regimeEspecialTributacao?: 0 | 1 | 2 | 3 | 4 | 5 | 6; // regTrib.regEspTrib (obrigatório, default 0=Nenhum)
};

/**
 * toma.end (TCEndereco). xLgr, nro e xBairro são obrigatórios no XSD: sem
 * logradouro ou bairro o grupo é omitido; sem número vai "S/N". endNac só sai
 * com IBGE (7 díg.) e CEP (8 díg.) válidos.
 */
export type EnderecoTomadorDPS = {
  readonly logradouro?: string;       // xLgr
  readonly numero?: string;           // nro
  readonly complemento?: string;      // xCpl
  readonly bairro?: string;           // xBairro
  readonly codigoMunicipio?: string;  // endNac.cMun (IBGE)
  readonly cep?: string;              // endNac.CEP
};

export type TomadorDPS = {
  readonly cnpj?: string;
  readonly cpf?: string;
  readonly nome?: string;      // xNome
  readonly endereco?: EnderecoTomadorDPS; // end
  readonly telefone?: string;  // fone
  readonly email?: string;     // email
};

export type ServicoDPS = {
  readonly codigoMunicipioPrestacao: string;   // serv.locPrest.cLocPrestacao
  readonly codigoTributacaoNacional: string;   // serv.cServ.cTribNac
  readonly descricao: string;                  // serv.cServ.xDescServ
};

export type ValoresDPS = {
  readonly valorServico: number;                 // valores.vServPrest.vServ
  readonly tributacaoISSQN?: 1 | 2 | 3 | 4;      // valores.trib.tribMun.tribISSQN (default 1)
  readonly retencaoISSQN?: 1 | 2 | 3;            // valores.trib.tribMun.tpRetISSQN (obrigatório, default 1=Não retido)
  readonly percentualTotalTributosSN?: number;   // valores.trib.totTrib.pTotTribSN; sem ele → indTotTrib=0
};

/**
 * Grupo IBS/CBS da DPS (Reforma Tributária — NT 007/2026).
 * Declara a situação tributária e classificação da operação;
 * o ADN calcula os valores de IBS e CBS a partir desses indicadores.
 */
export type IBSCBSDps = {
  readonly finNFSe: string;      // finalidade da NFS-e (TSRTCFinNFSe)
  readonly cIndOp: string;       // código indicador de operação, 6 díg. (TSRTCCodIndOp)
  readonly indDest: 0 | 1;       // indicador do destinatário (TSRTCIndDest)
  readonly cst: string;          // situação tributária, 3 díg. (TSRTCCodSitTrib) — '000' = integral
  readonly cClassTrib: string;   // classificação tributária, 6 díg. (TSRTCCodClassTrib)
};

/**
 * Grupo `subst` do infDPS: presente apenas na NFS-e substituta. Ao receber uma
 * DPS com `chSubstda` preenchida, o ADN cancela a nota original e gera a substituta.
 */
export type SubstituicaoDPS = {
  readonly chaveSubstituida: string; // chSubstda — chave (50 posições) da NFS-e substituída
  readonly cMotivo?: number;         // cMotivo — código do motivo da substituição
  readonly xMotivo?: string;         // xMotivo — descrição do motivo
};

export type DPSProps = {
  readonly ambiente?: DPSAmbiente;               // tpAmb (default preenchido pelo NFSeCore)
  readonly dataEmissao?: Date;                   // dhEmi (default: agora)
  readonly versaoAplicativo?: string;            // verAplic (default '1.00')
  readonly serie: string | number;              // serie
  readonly numero: string | number;             // nDPS
  readonly competencia?: string;                // dCompet YYYY-MM-DD (default: data de dhEmi)
  readonly tipoEmitente?: 1 | 2 | 3;            // tpEmit (default 1)
  readonly codigoMunicipioEmissor?: string;      // cLocEmi (default: codigoMunicipio do NFSeCore)
  readonly substituicao?: SubstituicaoDPS;       // grupo subst (somente NFS-e substituta)
  readonly prestador: PrestadorDPS;
  readonly tomador?: TomadorDPS;
  readonly servico: ServicoDPS;
  readonly valores: ValoresDPS;
  readonly ibsCbs?: IBSCBSDps;   // grupo IBS/CBS (NT 007/2026 — Reforma Tributária)
};
