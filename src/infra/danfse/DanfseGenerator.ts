import { DFeError } from '@brasil-fiscal/core';
import type { DanfseData, DanfsePessoa } from './xml-parser';
import { LOGO_NFSE_PNG_BASE64 } from './logo';

interface PdfDoc {
  on(event: string, handler: (...args: unknown[]) => void): PdfDoc;
  end(): void;
  fontSize(size: number): PdfDoc;
  font(name: string): PdfDoc;
  fillColor(color: string): PdfDoc;
  strokeColor(color: string): PdfDoc;
  lineWidth(width: number): PdfDoc;
  text(text: string, x: number, y: number, options?: Record<string, unknown>): PdfDoc;
  rect(x: number, y: number, w: number, h: number): PdfDoc;
  stroke(): PdfDoc;
  fill(color?: string): PdfDoc;
  moveTo(x: number, y: number): PdfDoc;
  lineTo(x: number, y: number): PdfDoc;
  image(src: Buffer, x: number, y: number, options?: Record<string, unknown>): PdfDoc;
  widthOfString(text: string): number;
  heightOfString(text: string, options?: Record<string, unknown>): number;
  save(): PdfDoc;
  restore(): PdfDoc;
  rotate(angle: number, options?: Record<string, unknown>): PdfDoc;
}

type QrLib = { toBuffer: (text: string, options?: Record<string, unknown>) => Promise<Buffer> };

export type DanfseOptions = {
  /** Marca d'água "CANCELADA" (o cancelamento é evento: o XML da NFS-e não o traz). */
  readonly cancelada?: boolean;
  /** Marca d'água "SUBSTITUÍDA" (NT 008, item 2.5.2). */
  readonly substituida?: boolean;
  /** Imprime o canhoto (bloco opcional na NT 008). Padrão: true. */
  readonly canhoto?: boolean;
};

// Geometria do DANFSe v2.1 (NT SE/CGNFS-e 008 v1.03, item 2.4.5), em pontos.
const CM = 72 / 2.54;
const PW = 595.28;
const PH = 841.89;
const M = 0.2 * CM; // margem: 0,15 a 0,20 cm (item 2.2.2)
const W = PW - M * 2; // ≥ 20,40 cm
const COL = W / 4;
const PAD = 4;
const ROW = 0.63 * CM; // altura mínima das linhas de campos
const ROW_ID = 0.67 * CM; // linhas da identificação e do valor total
const ROW_AUSENTE = 0.32 * CM; // bloco suprimido (notas 2 a 4)
const GRAY = '#F2F2F2'; // cinza claro 5% (item 2.2.3)
const RED = '#FF0000'; // M100/Y100
const K35 = '#A6A6A6';
const BOLD = 'Helvetica-Bold'; // métricas de Arial
const REG = 'Helvetica';

const colX = (i: number) => M + COL * i;

async function loadPdfKit(): Promise<new (options: Record<string, unknown>) => PdfDoc> {
  try {
    const mod = await import('pdfkit');
    return (mod as { default?: unknown }).default as new (options: Record<string, unknown>) => PdfDoc;
  } catch {
    throw new DFeError('pdfkit não está instalado. Instale com: npm install pdfkit');
  }
}

async function loadQrCode(): Promise<QrLib | null> {
  try {
    const mod = (await import('qrcode')) as unknown as QrLib & { default?: QrLib };
    return mod.default ?? mod;
  } catch {
    return null; // sem qrcode, a URL de consulta sai em texto
  }
}

type Cell = { label: string; value: string; span?: number; destaque?: boolean; sombra?: boolean };

/** Linha suprimível (nota 6): some quando todos os campos vierem sem dado. */
const temDado = (cells: Cell[]) => cells.some((c) => c.value !== '-');

export class DanfseGenerator {
  async generate(data: DanfseData, options: DanfseOptions = {}): Promise<Buffer> {
    const PDFDocument = await loadPdfKit();
    const qr = await loadQrCode();
    const qrPng = qr ? await qr.toBuffer(data.urlConsulta, { margin: 0, width: 300, errorCorrectionLevel: 'M' }) : null;

    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 0,
        info: { Title: `DANFSe ${data.numeroNfse}`, Subject: data.chaveAcesso, Creator: '@brasil-fiscal/nfse' }
      });
      const chunks: Buffer[] = [];
      doc.on('data', (c: unknown) => chunks.push(c as Buffer));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      try {
        this.render(doc, data, qrPng, options);
        doc.end();
      } catch (err) {
        reject(err);
      }
    });
  }

  private render(doc: PdfDoc, d: DanfseData, qrPng: Buffer | null, opts: DanfseOptions): void {
    // Marca d'água primeiro: em cinza sólido, fica por baixo do conteúdo.
    const marcas = [opts.cancelada && 'CANCELADA', opts.substituida && 'SUBSTITUÍDA'].filter(Boolean) as string[];
    marcas.forEach((m, i) => this.marcaDagua(doc, m, (i - (marcas.length - 1) / 2) * 110));

    doc.lineWidth(0.5).strokeColor('#000000');
    let y = this.cabecalho(doc, d);
    y = this.identificacao(doc, d, qrPng, y);

    y = this.secao(doc, 'PRESTADOR / FORNECEDOR', y, [
      ...this.linhasPessoa(d.prestador, true),
      [
        { label: 'Simples Nacional na Data de Competência', value: d.simplesNacional },
        { label: 'Regime de Apuração Tributária pelo SN', value: d.regimeApuracaoSN, span: 2 },
        { label: 'Reg. Apur. Tributária pelo SN para IBS/CBS', value: d.regimeApuracaoIbsCbsSN }
      ]
    ]);
    y = d.tomador
      ? this.secao(doc, 'TOMADOR / ADQUIRENTE', y, this.linhasPessoa(d.tomador, true))
      : this.aviso(doc, 'TOMADOR/ADQUIRENTE DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e', y);
    if (d.destinatario) {
      y = this.secao(doc, 'DESTINATÁRIO DA OPERAÇÃO', y, this.linhasPessoa(d.destinatario, false));
    } else {
      y = this.aviso(
        doc,
        d.destinatarioEhTomador
          ? 'O DESTINATÁRIO É O PRÓPRIO TOMADOR/ADQUIRENTE DA OPERAÇÃO'
          : 'DESTINATÁRIO DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e',
        y
      );
    }
    y = d.intermediario
      ? this.secao(doc, 'INTERMEDIÁRIO DA OPERAÇÃO', y, this.linhasPessoa(d.intermediario, true))
      : this.aviso(doc, 'INTERMEDIÁRIO DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e', y);

    y = this.servico(doc, d, y);
    y = this.issqn(doc, d, y);

    const f = d.federal;
    y = this.secao(doc, 'TRIBUTAÇÃO FEDERAL (EXCETO CBS)', y, [
      [
        { label: 'IRRF', value: f.irrf },
        { label: 'Contribuição Previdenciária - Retida', value: f.contribuicaoPrevidenciaria },
        { label: 'Contribuições Sociais - Retidas', value: f.contribuicoesSociais }
      ],
      ...(f.exibirPisCofins
        ? [
            [
              { label: 'PIS - Débito Apuração Própria', value: f.pis },
              { label: 'COFINS - Débito Apuração Própria', value: f.cofins },
              { label: 'Descrição Contrib. Sociais - Retidas', value: f.descricaoContribuicoes, span: 2 }
            ]
          ]
        : [])
    ]);

    const t = d.ibsCbs;
    y = this.secao(doc, 'TRIBUTAÇÃO IBS / CBS', y, [
      [
        { label: 'CST / cClassTrib', value: t.cstClassTrib },
        {
          label: 'Indicador de Operação / Código IBGE Incidência / Município Incidência / Sigla UF',
          value: t.indicadorOperacao,
          span: 2
        }
      ],
      [
        { label: 'Ajustes da Base de Cálculo', value: t.exclusoesReducoes },
        { label: 'Base de Cálculo Após Ajustes', value: t.baseCalculo },
        { label: 'Red. Alíquota IBS / Red. Alíquota CBS', value: t.reducaoAliquotas },
        { label: 'Alíquota - IBS UF / IBS Mun', value: t.aliquotasIbs }
      ],
      [
        { label: 'Alíq. Efetiva Municipal - IBS', value: t.aliqEfetivaMun },
        { label: 'Valor Apurado Municipal - IBS', value: t.valorMun },
        { label: 'Alíq. Efetiva Estadual - IBS', value: t.aliqEfetivaUf },
        { label: 'Valor Apurado Estadual - IBS', value: t.valorUf }
      ],
      [
        { label: 'Valor Total Apurado - IBS', value: t.totalIbs },
        { label: 'Alíquota - CBS', value: t.aliquotaCbs },
        { label: 'Alíquota Efetiva - CBS', value: t.aliqEfetivaCbs },
        { label: 'Valor Total Apurado - CBS', value: t.totalCbs }
      ]
    ]);

    // Bloco SIMPLES NACIONAL: suprimido para não optante (item 2.3.3).
    if (d.optanteSimples) {
      const s = d.simples;
      const aliquotas: Cell[] = [
        { label: 'Alíq. Total do IBS no Simples Nacional', value: s.aliquotaIbs },
        { label: 'Valor Apurado do IBS no Simples Nacional', value: s.valorIbs },
        { label: 'Alíq. da CBS no Simples Nacional', value: s.aliquotaCbs },
        { label: 'Valor Apurado da CBS no Simples Nacional', value: s.valorCbs }
      ];
      y = this.secao(doc, 'SIMPLES NACIONAL', y, [
        [{ label: 'Receita Bruta no Simples Nacional', value: s.receitaBruta }],
        ...(temDado(aliquotas) ? [aliquotas] : [])
      ]);
    }

    const v = d.totais;
    y = this.secao(
      doc,
      'VALOR TOTAL DA NFS-e',
      y,
      [
        [
          { label: 'VALOR DA OPERAÇÃO / SERVIÇO', value: v.valorServico, destaque: true },
          { label: 'Desconto Incondicionado', value: v.descontoIncondicionado },
          { label: 'Desconto Condicionado', value: v.descontoCondicionado }
        ],
        [
          { label: 'Total das Retenções (ISSQN / Federais)', value: v.totalRetencoes },
          { label: 'VALOR LÍQUIDO DA NFS-e', value: v.valorLiquido, destaque: true },
          { label: 'Total do IBS/CBS', value: v.totalIbsCbs },
          { label: 'VALOR LÍQUIDO DA NFS-e + IBS/CBS', value: v.valorLiquidoComIbsCbs, destaque: true, sombra: true }
        ]
      ],
      ROW_ID
    );

    const canhoto = opts.canhoto ?? true;
    const fimInfo = canhoto ? PH - M - ROW_ID - 6 : PH - M;
    this.informacoesComplementares(doc, d, y, fimInfo);
    if (canhoto) this.canhoto(doc, d, fimInfo);
    doc.lineWidth(1).rect(M, M, W, PH - M * 2).stroke();
  }

  // ── blocos ──

  private cabecalho(doc: PdfDoc, d: DanfseData): number {
    const h = 1.16 * CM;
    doc.rect(M, M, W, h).fill(GRAY);
    doc.fillColor('#000000');
    doc.image(Buffer.from(LOGO_NFSE_PNG_BASE64, 'base64'), M + 0.19 * CM, M + 0.14 * CM, { height: 0.85 * CM });
    doc.font(BOLD).fontSize(9);
    const linhas = d.homologacao ? [M + 3, M + 12.5, M + 22] : [M + 7, M + 17];
    doc.text('DANFSe v2.1', colX(1), linhas[0], { width: COL * 2, align: 'center' });
    doc.text('Documento Auxiliar da NFS-e', colX(1), linhas[1], { width: COL * 2, align: 'center' });
    if (d.homologacao) {
      doc.fillColor(RED).text('NFS-e SEM VALIDADE JURÍDICA', colX(1), linhas[2], { width: COL * 2, align: 'center' });
      doc.fillColor('#000000');
    }
    const x = colX(3) + PAD;
    if (d.municipioEmissor) {
      doc.font(REG).fontSize(8).text(`Município: ${d.municipioEmissor}`, x, M + 3, {
        width: COL - PAD * 2,
        height: 19,
        ellipsis: true
      });
    }
    doc.font(REG).fontSize(6);
    doc.text(`Ambiente Gerador: ${d.ambienteGerador}`, x, M + h - 15.5);
    doc.text(`Tipo de Ambiente: ${d.tipoAmbiente}`, x, M + h - 8.5);
    this.hline(doc, M + h);
    return M + h;
  }

  private identificacao(doc: PdfDoc, d: DanfseData, qrPng: Buffer | null, y: number): number {
    const top = y;
    const campo = (label: string, value: string, col: number, yy: number, w = COL) => {
      doc.font(BOLD).fontSize(7).fillColor('#000000').text(label, colX(col) + PAD, yy + 3.5);
      doc.font(REG).fontSize(7).text(this.fit(doc, value, w - PAD * 2), colX(col) + PAD, yy + 11.5);
    };
    campo('CHAVE DE ACESSO DA NFS-e', d.chaveAcesso, 0, y, COL * 3);
    y += 0.77 * CM;
    campo('NÚMERO DA NFS-e', d.numeroNfse, 0, y);
    campo('COMPETÊNCIA DA NFS-e', d.competencia, 1, y);
    campo('DATA E HORA DA EMISSÃO DA NFS-e', d.dataEmissaoNfse, 2, y);
    y += ROW_ID;
    campo('NÚMERO DA DPS', d.numeroDps, 0, y);
    campo('SÉRIE DA DPS', d.serieDps, 1, y);
    campo('DATA E HORA DA EMISSÃO DA DPS', d.dataEmissaoDps, 2, y);
    y += ROW_ID;
    doc.rect(colX(0), y, COL, ROW_ID).fill(GRAY);
    campo('EMITENTE DA NFS-e', d.emitenteNfse, 0, y);
    campo('SITUAÇÃO DA NFS-e', d.situacao, 1, y);
    campo('FINALIDADE', d.finalidade, 2, y);
    y += ROW_ID;

    // QR Code: mínimo 1,52 × 1,52 cm, em X 17,48 / Y 1,67 cm (item 2.4.3).
    const qrSize = 1.52 * CM;
    const qrX = colX(3) + (COL - qrSize) / 2;
    if (qrPng) {
      doc.image(qrPng, qrX, top + 0.19 * CM, { width: qrSize, height: qrSize });
    } else {
      doc.font(REG).fontSize(5).fillColor('#000000').text(d.urlConsulta, colX(3) + PAD, top + 5, { width: COL - PAD * 2 });
    }
    doc.font(REG).fontSize(6).fillColor('#000000').text(
      'A autenticidade desta NFS-e pode ser verificada pela leitura deste código QR ou pela consulta da chave de acesso no portal nacional da NFS-e',
      colX(3) + PAD,
      top + 0.19 * CM + qrSize + 3,
      { width: COL - PAD * 2, lineGap: -0.6 }
    );
    this.hline(doc, y);
    return y;
  }

  private linhasPessoa(p: DanfsePessoa, comIM: boolean): Cell[][] {
    return [
      [
        { label: 'CNPJ / CPF / NIF', value: p.documento },
        ...(comIM ? [{ label: 'Indicador Municipal (Inscrição)', value: p.inscricaoMunicipal }] : [{ label: '', value: '' }]),
        { label: 'Telefone', value: p.telefone }
      ],
      [
        { label: 'Nome / Nome Empresarial', value: p.nome, span: 2 },
        { label: 'Município / Sigla UF', value: p.municipioUf },
        { label: 'Código IBGE / CEP', value: p.ibgeCep }
      ],
      [
        { label: 'Endereço', value: p.endereco, span: 2 },
        { label: 'E-mail', value: p.email, span: 2 }
      ]
    ];
  }

  private servico(doc: PdfDoc, d: DanfseData, y: number): number {
    const s = d.servico;
    y = this.secao(
      doc,
      'SERVIÇO PRESTADO',
      y,
      [
        [
          { label: 'Código de Tributação Nacional / Municipal', value: s.codigoTributacao },
          { label: 'Código da NBS', value: s.codigoNbs },
          { label: 'Local da Prestação / Sigla UF / País', value: s.localPrestacao }
        ]
      ],
      ROW,
      false
    );
    // Descrição do código de tributação: sem rótulo, uma linha (0,38 cm).
    doc.font(REG).fontSize(7).fillColor('#000000');
    doc.text(this.fit(doc, s.descricaoTributacao, W - PAD * 2), M + PAD, y + 2);
    y += 0.38 * CM;
    if (s.atividadeSimples !== '-') {
      this.linha(doc, [{ label: 'Código da Atividade do Simples Nacional', value: s.atividadeSimples, span: 4 }], y, 0);
      y += ROW;
    }
    // Descrição do serviço: até 1.300 caracteres; cresce até 6 linhas.
    const w = W - PAD * 2;
    doc.font(BOLD).fontSize(6).text('Descrição do Serviço', M + PAD, y + 2.5);
    doc.font(REG).fontSize(7);
    const altura = Math.min(doc.heightOfString(s.descricao, { width: w }), 6 * 8.2);
    doc.text(s.descricao, M + PAD, y + 9.2, { width: w, height: altura, ellipsis: true, lineGap: 0 });
    y += Math.max(ROW, 9.2 + altura + 2.5);
    this.hline(doc, y);
    return y;
  }

  private issqn(doc: PdfDoc, d: DanfseData, y: number): number {
    const i = d.issqn;
    if (i.naoSujeito) return this.aviso(doc, 'TRIBUTAÇÃO MUNICIPAL (ISSQN) - OPERAÇÃO NÃO SUJEITA AO ISSQN', y);
    const regime: Cell[] = [
      { label: 'Regime Especial de Tributação do ISSQN', value: i.regimeEspecial },
      { label: 'Tipo de Imunidade do ISSQN', value: i.tipoImunidade },
      { label: 'Suspensão da Exigibilidade do ISSQN', value: i.suspensao },
      { label: 'Número Processo Suspensão', value: i.processoSuspensao }
    ];
    const beneficio: Cell[] = [
      { label: 'Benefício Municipal', value: i.beneficioMunicipal },
      { label: 'Cálculo do BM', value: i.calculoBM },
      { label: 'Total de Ajustes (Deduções/Reduções)', value: i.totalAjustes },
      { label: 'Desconto Incondicionado', value: i.descontoIncondicionado }
    ];
    return this.secao(doc, 'TRIBUTAÇÃO MUNICIPAL (ISSQN)', y, [
      [
        { label: 'Tipo de Tributação do ISSQN', value: i.tipoTributacao },
        { label: 'Município / Sigla UF / País de Incidência do ISSQN', value: i.municipioIncidencia, span: 2 }
      ],
      // Regime "0 - Nenhum" não é dado: a linha some se só ele estiver preenchido.
      ...(temDado(regime.map((c) => (c.value === 'Nenhum' ? { ...c, value: '-' } : c))) ? [regime] : []),
      ...(temDado(beneficio) ? [beneficio] : []),
      [
        { label: 'BC ISSQN', value: i.baseCalculo },
        { label: 'Alíquota Aplicada', value: i.aliquota },
        { label: 'Retenção do ISSQN', value: i.retencao },
        { label: 'ISSQN Apurado', value: i.valor }
      ]
    ]);
  }

  /** Bloco suprimido: só o aviso, em altura mínima (notas 2 a 4). */
  private aviso(doc: PdfDoc, texto: string, y: number): number {
    doc.font(BOLD).fontSize(7).fillColor('#000000').text(texto, M, y + (ROW_AUSENTE - 7) / 2 + 0.5, {
      width: W,
      align: 'center'
    });
    this.hline(doc, y + ROW_AUSENTE);
    return y + ROW_AUSENTE;
  }

  /**
   * Seção do DANFSe: a 1ª linha tem o título na coluna 0 (fundo cinza) e as células
   * nas colunas 1–3; as linhas seguintes usam as 4 colunas.
   */
  private secao(doc: PdfDoc, titulo: string, y: number, linhas: Cell[][], altura = ROW, fechar = true): number {
    doc.rect(colX(0), y, COL, altura).fill(GRAY);
    doc.font(BOLD).fontSize(7).fillColor('#000000').text(titulo, colX(0) + PAD, y + 2.6, { width: COL - PAD * 2 });
    linhas.forEach((linha, i) => this.linha(doc, linha, y + altura * i, i === 0 ? 1 : 0, altura));
    const fim = y + altura * linhas.length;
    if (fechar) this.hline(doc, fim);
    return fim;
  }

  private linha(doc: PdfDoc, cells: Cell[], y: number, colInicial: number, altura = ROW): void {
    let col = colInicial;
    for (const c of cells) {
      const span = c.span ?? 1;
      const w = COL * span - PAD * 2;
      const x = colX(col) + PAD;
      if (c.sombra) doc.rect(colX(col), y, COL * span, altura).fill(GRAY);
      if (c.label) {
        doc.font(BOLD).fontSize(c.destaque ? 7 : 6).fillColor('#000000').text(this.fit(doc, c.label, w), x, y + 2.5);
        doc.font(REG).fontSize(7).text(this.fit(doc, c.value, w), x, y + 9.7);
      }
      col += span;
    }
  }

  private informacoesComplementares(doc: PdfDoc, d: DanfseData, y: number, limite: number): void {
    const w = W - PAD * 2;
    doc.font(BOLD).fontSize(7).fillColor('#000000').text('INFORMAÇÕES COMPLEMENTARES', M + PAD, y + 2.6);
    doc.font(REG).fontSize(7);
    // A linha da Lei 12.741 é fixa; o resto ocupa o espaço que sobrar e é abreviado.
    const hTotais = doc.heightOfString(d.totaisTributos, { width: w });
    let cy = y + 12;
    if (d.informacoesComplementares) {
      const disponivel = Math.max(0, limite - cy - hTotais - 6);
      const h = Math.min(doc.heightOfString(d.informacoesComplementares, { width: w }), disponivel);
      if (h > 0) {
        doc.text(d.informacoesComplementares, M + PAD, cy, { width: w, height: h, ellipsis: true });
        cy += h + 1;
      }
    }
    doc.text(d.totaisTributos, M + PAD, cy, { width: w });
  }

  private canhoto(doc: PdfDoc, d: DanfseData, y: number): void {
    const by = y + 3;
    const h = ROW_ID;
    doc.lineWidth(0.5);
    doc.rect(M + 3, by, W - 6, h).stroke();
    doc.moveTo(colX(1), by).lineTo(colX(1), by + h).stroke();
    doc.moveTo(colX(2), by).lineTo(colX(2), by + h).stroke();
    doc.font(BOLD).fontSize(7).fillColor('#000000');
    doc.text('DATA CIENTIFICAÇÃO', colX(0) + PAD + 1, by + 3);
    doc.text('IDENTIFICAÇÃO E ASSINATURA', colX(1) + PAD + 1, by + 3);
    doc.text('Nº NFS-e / CHAVE NFS-e', colX(2) + PAD + 1, by + 3);
    doc.font(REG).fontSize(7).text(`${d.numeroNfse} / ${d.chaveAcesso}`, colX(2) + PAD + 1, by + 10.5);
  }

  /** Marca d'água diagonal, Arial ≥ 50 pt, cinza K35 (itens 2.5.1 e 2.5.2). */
  private marcaDagua(doc: PdfDoc, texto: string, dy: number): void {
    const tamanho = 60;
    const largura = PW * 1.4; // texto girado: área maior que a página para não quebrar linha
    const x = (PW - largura) / 2;
    doc.save();
    doc.rotate(-40, { origin: [PW / 2, PH / 2] });
    doc.fillColor(K35).font(REG).fontSize(tamanho);
    doc.text(texto, x, PH / 2 + dy - tamanho / 2, { width: largura, align: 'center', lineBreak: false });
    doc.restore();
    doc.fillColor('#000000');
  }

  // ── utilitários ──

  private hline(doc: PdfDoc, y: number): void {
    doc.lineWidth(0.5).moveTo(M, y).lineTo(M + W, y).stroke();
  }

  /** Corta com reticências para caber em uma linha de largura `w` (fonte atual). */
  private fit(doc: PdfDoc, text: string, w: number): string {
    if (doc.widthOfString(text) <= w) return text;
    let t = text;
    while (t.length > 1 && doc.widthOfString(t + '...') > w) t = t.slice(0, -1);
    return t.trimEnd() + '...';
  }
}
