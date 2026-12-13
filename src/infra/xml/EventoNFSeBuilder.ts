import { tag, tagGroup, formatDate, cleanCnpj } from '@brasil-fiscal/core';
import type {
  AnaliseFiscalCancelamentoInput,
  CancelamentoInput,
  ConfirmacaoInput,
  EventoBaseInput,
  PapelManifestacao,
  RejeicaoInput
} from '../../domain/evento';
import type { LeiauteNFSe } from '../../shared/constants/adn-urls';
import { gerarIdEvento } from '../../shared/helpers/evento-id';

const NFSE_NAMESPACE = 'http://www.sped.fazenda.gov.br/nfse';
// versao do pedRegEvento: o XSD 1.01 aceita 1.00|1.01 (a lib sempre mandou 1.00); o 1.02 so aceita 1.02.
const VERSAO_EVENTO: Record<LeiauteNFSe, string> = { '1.01': '1.00', '1.02': '1.02' };
const VER_APLIC_PADRAO = '1.00';

/** Tipos de evento que o contribuinte registra (tiposEventos_v1.0x.xsd). */
export const TIPOS_EVENTO_NFSE = {
  cancelamento: '101101',
  analiseFiscalCancelamento: '101103',
  confirmacaoPrestador: '202201',
  confirmacaoTomador: '203202',
  confirmacaoIntermediario: '204203',
  rejeicaoPrestador: '202205',
  rejeicaoTomador: '203206',
  rejeicaoIntermediario: '204207'
} as const;

const PAPEL: Record<PapelManifestacao, { conf: string; rej: string; nome: string }> = {
  prestador: { conf: '202201', rej: '202205', nome: 'Prestador' },
  tomador: { conf: '203202', rej: '203206', nome: 'Tomador' },
  intermediario: { conf: '204203', rej: '204207', nome: 'Intermediário' }
};

function motivo(xMotivo: string | undefined, obrigatorio: boolean): string {
  if (xMotivo === undefined || xMotivo === '') {
    if (obrigatorio) throw new Error('xMotivo deve ter entre 15 e 255 caracteres');
    return '';
  }
  if (xMotivo.length < 15 || xMotivo.length > 255) {
    throw new Error('xMotivo deve ter entre 15 e 255 caracteres');
  }
  return tag('xMotivo', xMotivo); // tag() já escapa
}

function papel(p: PapelManifestacao): (typeof PAPEL)[PapelManifestacao] {
  const v = PAPEL[p];
  if (!v) throw new Error('papel deve ser prestador, tomador ou intermediario');
  return v;
}

/**
 * Pedido de registro de evento da NFS-e Nacional (pedRegEvento): infPedReg =
 * tpAmb, verAplic, dhEvento, CNPJAutor|CPFAutor, chNFSe e o grupo do evento.
 * Assina-se o <infPedReg>; a <Signature> entra como irmã, logo após </infPedReg>.
 */
export class EventoNFSeBuilder {
  constructor(private readonly leiaute: LeiauteNFSe = '1.01') {}

  /** e101101 — cancelamento. */
  cancelamento(i: CancelamentoInput): string {
    return this.montar(i, '101101', tag('xDesc', 'Cancelamento de NFS-e') + tag('cMotivo', i.cMotivo) + motivo(i.xMotivo, true));
  }

  /** e101103 — solicitação de análise fiscal para cancelamento (fora do prazo, p.ex.). */
  analiseFiscalCancelamento(i: AnaliseFiscalCancelamentoInput): string {
    if (![1, 2, 9].includes(i.cMotivo)) throw new Error('cMotivo deve ser 1, 2 ou 9');
    return this.montar(
      i,
      '101103',
      tag('xDesc', 'Solicitação de Análise Fiscal para Cancelamento de NFS-e') +
        tag('cMotivo', i.cMotivo) +
        motivo(i.xMotivo, true)
    );
  }

  /** e202201 / e203202 / e204203 — confirmação do prestador, tomador ou intermediário. */
  confirmacao(i: ConfirmacaoInput): string {
    const p = papel(i.papel);
    return this.montar(i, p.conf, tag('xDesc', `Manifestação de NFS-e - Confirmação do ${p.nome}`));
  }

  /** e202205 / e203206 / e204207 — rejeição do prestador, tomador ou intermediário. */
  rejeicao(i: RejeicaoInput): string {
    const p = papel(i.papel);
    if (![1, 2, 3, 4, 5, 9].includes(i.cMotivo)) throw new Error('cMotivo da rejeicao deve ser 1 a 5 ou 9');
    return this.montar(
      i,
      p.rej,
      tag('xDesc', `Manifestação de NFS-e - Rejeição do ${p.nome}`) + tag('cMotivo', i.cMotivo) + motivo(i.xMotivo, false)
    );
  }

  private montar(input: EventoBaseInput, tpEvento: string, conteudo: string): string {
    // Chave de 50 posicoes: alfanumerica no leiaute 1.02 (NT 009).
    const chave = input.chaveAcesso.toUpperCase().replace(/[^0-9A-Z]/g, '');
    const autor = input.autorCnpj
      ? tag('CNPJAutor', cleanCnpj(input.autorCnpj))
      : tag('CPFAutor', (input.autorCpf ?? '').replace(/\D/g, ''));
    const infPedReg =
      `<infPedReg Id="${gerarIdEvento({ chaveAcesso: chave, tipoEvento: tpEvento })}">` +
      tag('tpAmb', input.ambiente ?? 2) +
      tag('verAplic', input.versaoAplicativo ?? VER_APLIC_PADRAO) +
      tag('dhEvento', formatDate(input.dataEvento ?? new Date())) +
      autor +
      tag('chNFSe', chave) +
      tagGroup(`e${tpEvento}`, conteudo) +
      '</infPedReg>';
    return (
      '<?xml version="1.0" encoding="UTF-8"?>' +
      `<pedRegEvento xmlns="${NFSE_NAMESPACE}" versao="${VERSAO_EVENTO[this.leiaute]}">` +
      infPedReg +
      '</pedRegEvento>'
    );
  }
}
