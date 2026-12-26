import type { CapturedRequest } from './types.js';

const SKIP = new Set(['host', 'connection', 'content-length', 'transfer-encoding', 'keep-alive', 'upgrade', 'expect', 'te', 'trailer', 'proxy-authorization', 'accept-encoding']);

export interface ReplayResult { status: number; ms: number; body: string; }

export function parseTarget(url: string): URL {
  let target: URL;
  try { target = new URL(url); } catch { throw new Error('Enter a full URL such as http://localhost:3000/webhook'); }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') throw new Error('Only http and https targets are allowed.');
  return target;
}

export async function replay(request: CapturedRequest, url: string, extra: Record<string, string> = {}): Promise<ReplayResult> {
  const target = parseTarget(url);
  const headers = Object.fromEntries(Object.entries(request.headers).filter(([k]) => !SKIP.has(k)));
  Object.assign(headers, extra);
  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  const started = Date.now();
  const response = await fetch(target, {
    method: request.method,
    headers,
    body: hasBody ? Buffer.from(request.body, 'base64') : undefined,
    redirect: 'manual',
    signal: AbortSignal.timeout(10_000),
  });
  const text = await response.text();
  return { status: response.status, ms: Date.now() - started, body: text.slice(0, 5000) };
}
