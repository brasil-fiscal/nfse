import type { CertificateProvider } from '@brasil-fiscal/core';
import { NFSeTransport } from '../../contracts/NFSeTransport';
import { NFSeRejectError } from '../../shared/errors/NFSeRejectError';
import { parseAdnErros } from '../../shared/helpers/adn-response';
import { gunzipBase64 } from '../../shared/helpers/compression';

export type AdnConsultaDeps = {
  readonly certificate: CertificateProvider;
  readonly transport: NFSeTransport;
  readonly baseUrl: string;
};

/** Mensagem de alerta/erro das APIs do ADN (Codigo + Descricao). */
export type MensagemAdn = {
  readonly codigo: string;
  readonly descricao: string;
  readonly complemento?: string;
};

/** Propriedade do JSON ignorando maiúsculas (o ADN usa PascalCase; .NET pode serializar camelCase). */
export function campo<T = unknown>(obj: unknown, nome: string): T | undefined {
  if (!obj || typeof obj !== 'object') return undefined;
  const k = Object.keys(obj).find((x) => x.toLowerCase() === nome.toLowerCase());
  return k ? ((obj as Record<string, unknown>)[k] as T) : undefined;
}

export function mensagens(obj: unknown, nome: string): MensagemAdn[] {
  return (campo<unknown[]>(obj, nome) ?? []).map((m) => ({
    codigo: String(campo(m, 'Codigo') ?? ''),
    descricao: String(campo(m, 'Descricao') ?? ''),
    complemento: (campo<string>(m, 'Complemento') ?? undefined) || undefined
  }));
}

/** ArquivoXml do ADN: GZip+Base64; aceita também o XML puro. */
export function arquivoXml(valor: unknown): string {
  const v = typeof valor === 'string' ? valor.trim() : '';
  if (!v || v.startsWith('<')) return v;
  try {
    return gunzipBase64(v);
  } catch {
    return Buffer.from(v, 'base64').toString('utf-8');
  }
}

/** GET autenticado; 2xx e 404 voltam como JSON; demais status viram NFSeRejectError. */
export async function getAdn(deps: AdnConsultaDeps, caminho: string): Promise<{ status: number; json: unknown }> {
  const cert = await deps.certificate.load();
  const res = await deps.transport.get(`${deps.baseUrl}${caminho}`, cert);
  let json: unknown;
  try {
    json = res.body ? JSON.parse(res.body) : undefined;
  } catch {
    json = undefined;
  }
  if ((res.statusCode >= 200 && res.statusCode < 300) || res.statusCode === 404) {
    return { status: res.statusCode, json };
  }
  const erros = parseAdnErros(res.body);
  const status = campo<string>(json, 'StatusProcessamento');
  const msg = campo<string>(json, 'mensagem');
  throw new NFSeRejectError(
    res.statusCode,
    erros.length ? erros : msg ? [{ descricao: msg }] : status ? [{ descricao: status }] : [],
    res.body.slice(0, 2000),
    'a consulta'
  );
}

/**
 * Código do serviço da parametrização municipal: código de tributação nacional
 * (6 dígitos) + municipal (3), no formato "01.01.01.000". Aceita 6 dígitos
 * (municipal "000"), 9 dígitos ou o formato com pontos.
 */
export function codigoServicoParametrizacao(codigo: string): string {
  const d = (codigo ?? '').replace(/\D/g, '');
  const nove = d.length === 6 ? `${d}000` : d;
  if (!/^\d{9}$/.test(nove)) {
    throw new Error('codigoServico: informe o codigo de tributacao nacional (6 digitos) + municipal (3)');
  }
  return `${nove.slice(0, 2)}.${nove.slice(2, 4)}.${nove.slice(4, 6)}.${nove.slice(6)}`;
}

/** Data no formato yyyy-MM-dd (aceita Date ou string já formatada). */
export function dataIso(d: Date | string): string {
  if (typeof d === 'string') {
    if (!/^\d{4}-\d{2}-\d{2}/.test(d)) throw new Error(`Data invalida: ${d} (use yyyy-MM-dd)`);
    return d.slice(0, 10);
  }
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
