import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Scheme } from './types.js';

export interface VerifyInput {
  scheme: Scheme;
  secret: string;
  headers: Record<string, string>;
  body: Buffer;
  /** Header name, only for the generic "hmac" scheme. */
  header?: string;
  now?: number;
}

export interface VerifyResult { valid: boolean; reason: string; }

const HEADERS = { github: 'x-hub-signature-256', stripe: 'stripe-signature', shopify: 'x-shopify-hmac-sha256' };

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function verify({ scheme, secret, headers, body, header, now = Date.now() }: VerifyInput): VerifyResult {
  if (!secret) return { valid: false, reason: 'Enter the signing secret.' };
  const name = (scheme === 'hmac' ? header ?? '' : HEADERS[scheme] ?? '').toLowerCase();
  if (!name) return { valid: false, reason: 'Enter the signature header name.' };
  const received = headers[name];
  if (!received) return { valid: false, reason: `The request has no "${name}" header.` };
  const hmac = (data: Buffer | string, encoding: 'hex' | 'base64') =>
    createHmac('sha256', secret).update(data).digest(encoding);
  const done = (ok: boolean, note = ''): VerifyResult => ({
    valid: ok,
    reason: ok ? `Signature matches.${note}` : 'Signature does not match. Check the secret and that the body was not changed.',
  });

  if (scheme === 'github') return done(same(received, `sha256=${hmac(body, 'hex')}`));
  if (scheme === 'shopify') return done(same(received, hmac(body, 'base64')));
  if (scheme === 'stripe') {
    const parts = received.split(',').map((p) => p.trim().split('='));
    const time = parts.find(([k]) => k === 't')?.[1];
    if (!time) return { valid: false, reason: 'The Stripe header has no timestamp.' };
    const expected = hmac(Buffer.concat([Buffer.from(`${time}.`), body]), 'hex');
    const ok = parts.some(([k, v]) => k === 'v1' && same(v ?? '', expected));
    const age = Math.round(now / 1000 - Number(time));
    return done(ok, age > 300 ? ` Note: it is ${age}s old, and Stripe libraries reject events older than 300s.` : '');
  }
  const value = received.replace(/^sha256=/i, '');
  return done(same(value.toLowerCase(), hmac(body, 'hex')) || same(value, hmac(body, 'base64')));
}
