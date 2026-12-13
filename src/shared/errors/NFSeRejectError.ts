import { DFeError } from '@brasil-fiscal/core';

export type NFSeErro = {
  readonly codigo?: string;
  readonly descricao?: string;
  readonly complemento?: string;
};

export class NFSeRejectError extends DFeError {
  constructor(
    public readonly statusCode: number,
    public readonly erros: NFSeErro[],
    /** Corpo cru da resposta do ADN (truncado), para log/diagnóstico. */
    public readonly corpo?: string,
    /** O que foi rejeitado, para a mensagem (default "a DPS"). */
    operacao = 'a DPS'
  ) {
    const first = erros[0];
    const compl = first?.complemento ? ` (${first.complemento})` : '';
    const detalhe = first ? `: [${first.codigo ?? ''}] ${first.descricao ?? ''}${compl}`.trimEnd() : '';
    super(`ADN rejeitou ${operacao} (HTTP ${statusCode})${detalhe}`);
    this.name = 'NFSeRejectError';
  }
}
