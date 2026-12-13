/** Motivo do cancelamento: 1=Erro na emissão, 2=Serviço não prestado, 9=Outros. */
export type MotivoCancelamento = 1 | 2 | 9;

export type CancelamentoInput = {
  readonly chaveAcesso: string; // 50 posições da NFS-e a cancelar (alfanuméricas no 1.02)
  readonly cMotivo: MotivoCancelamento;
  readonly xMotivo: string; // descrição do motivo (15 a 255 caracteres)
  readonly autorCnpj?: string; // CNPJ do autor do evento
  readonly autorCpf?: string; // CPF do autor do evento (alternativa ao CNPJ)
  /** @deprecated ignorado: o pedRegEvento não leva nPedRegEvento (leiaute 1.00/1.01). */
  readonly nPedRegEvento?: number;
  readonly ambiente?: 1 | 2; // tpAmb (default preenchido pelo NFSeCore)
  readonly dataEvento?: Date; // dhEvento (default: agora)
  readonly versaoAplicativo?: string; // verAplic (default '1.00')
};

/** Campos comuns a todo pedido de registro de evento (pedRegEvento). */
export type EventoBaseInput = {
  readonly chaveAcesso: string;
  readonly autorCnpj?: string;
  readonly autorCpf?: string;
  readonly ambiente?: 1 | 2;
  readonly dataEvento?: Date;
  readonly versaoAplicativo?: string;
};

/** Quem manifesta: o prestador, o tomador ou o intermediário da NFS-e. */
export type PapelManifestacao = 'prestador' | 'tomador' | 'intermediario';

/** e202201 / e203202 / e204203 — confirmação da NFS-e. */
export type ConfirmacaoInput = EventoBaseInput & { readonly papel: PapelManifestacao };

/** Motivo da rejeição (TSCodMotivoRejeicao): 1 a 5 ou 9 = outros. */
export type MotivoRejeicao = 1 | 2 | 3 | 4 | 5 | 9;

/** e202205 / e203206 / e204207 — rejeição da NFS-e. */
export type RejeicaoInput = EventoBaseInput & {
  readonly papel: PapelManifestacao;
  readonly cMotivo: MotivoRejeicao;
  /** Opcional (15 a 255 caracteres). */
  readonly xMotivo?: string;
};

/** e101103 — solicitação de análise fiscal para cancelamento (motivo 1, 2 ou 9). */
export type AnaliseFiscalCancelamentoInput = EventoBaseInput & {
  readonly cMotivo: MotivoCancelamento;
  readonly xMotivo: string;
};
