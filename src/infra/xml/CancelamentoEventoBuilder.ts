import { CancelamentoInput } from '../../domain/evento';
import type { LeiauteNFSe } from '../../shared/constants/adn-urls';
import { EventoNFSeBuilder } from './EventoNFSeBuilder';

/**
 * Pedido de registro do evento de cancelamento (e101101) da NFS-e Nacional.
 * Mantido por compatibilidade; delega ao EventoNFSeBuilder.
 */
export class CancelamentoEventoBuilder {
  private readonly eventos: EventoNFSeBuilder;

  constructor(leiaute: LeiauteNFSe = '1.01') {
    this.eventos = new EventoNFSeBuilder(leiaute);
  }

  build(input: CancelamentoInput): string {
    return this.eventos.cancelamento(input);
  }
}
