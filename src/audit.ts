import { createHmac } from 'node:crypto';
import { replay } from './replay.js';
import type { CapturedRequest, Scheme } from './types.js';

export interface AuditInput { request: CapturedRequest; url: string; scheme: Scheme; secret: string; header?: string; }
export interface Check { name: string; expect: 'accept' | 'reject'; status: number | null; pass: boolean; fix: string; }
export interface AuditResult { passed: number; total: number; checks: Check[]; }

const HEADERS = { github: 'x-hub-signature-256', stripe: 'stripe-signature', shopify: 'x-shopify-hmac-sha256' };

/** Returns a function that signs any body the way the captured request was signed. */
function signer({ request, scheme, secret, header }: AuditInput): { name: string; sign: (body: Buffer, key?: string, time?: number) => string } {
  const name = (scheme === 'hmac' ? header ?? '' : HEADERS[scheme] ?? '').toLowerCase();
  if (!secret) throw new Error('Enter the signing secret.');
  if (!name) throw new Error('Enter the signature header name.');
  const captured = request.headers[name];
  if (!captured) throw new Error(`The request has no "${name}" header.`);
  // GitHub, Shopify and Stripe have fixed formats; a custom header is copied from the captured value.
  const prefix = scheme === 'github' ? 'sha256=' : scheme === 'hmac' && /^sha256=/i.test(captured) ? captured.slice(0, 7) : '';
  const encoding = scheme === 'shopify' || (scheme === 'hmac' && !/^[0-9a-f]{64}$/i.test(captured.slice(prefix.length))) ? 'base64' : 'hex';
  return {
    name,
    sign(body, key = secret, time = Math.floor(Date.now() / 1000)) {
      const mac = (data: Buffer) => createHmac('sha256', key).update(data).digest(encoding);
      return scheme === 'stripe' ? `t=${time},v1=${mac(Buffer.concat([Buffer.from(`${time}.`), body]))}` : prefix + mac(body);
    },
  };
}

/** Sends a captured webhook to an app, once correctly and then in the ways it must survive or refuse. */
export async function audit(input: AuditInput): Promise<AuditResult> {
  const { request, url } = input;
  const { name, sign } = signer(input);
  const body = Buffer.from(request.body, 'base64');
  const changed = Buffer.concat([body, Buffer.from(' ')]);

  async function send(signature: string | null, payload = body): Promise<number> {
    const headers = { ...request.headers };
    delete headers[name];
    if (signature !== null) headers[name] = signature;
    return (await replay({ ...request, headers, body: payload.toString('base64') }, url)).status;
  }

  const checks: Check[] = [];
  async function check(title: string, expect: Check['expect'], run: () => Promise<number>, fix: string): Promise<boolean> {
    const status = await run();
    const pass = expect === 'accept' ? status >= 200 && status < 300 : status >= 400 && status < 500;
    checks.push({ name: title, expect, status, pass, fix: pass ? '' : status >= 500 ? `Your app crashed (${status}). ${fix}` : fix });
    return pass;
  }

  // The first delivery throws if the app cannot be reached, so the caller can say why.
  const valid = await check('Correctly signed event is accepted', 'accept', () => send(sign(body)),
    'Check the URL, and that your app uses this same secret. The other checks need this one to pass.');
  if (valid) {
    await check('Same event delivered twice is accepted', 'accept', () => send(sign(body)),
      'Providers retry. Record the event id and answer 2xx for one you already handled.');
    await check('Signature from a wrong secret is rejected', 'reject', () => send(sign(body, `${input.secret}-wrong`)),
      'Compute the HMAC with your secret and answer 401 when it differs.');
    await check('Body changed after signing is rejected', 'reject', () => send(sign(body), changed),
      'Verify against the raw bytes, before any JSON parsing.');
    await check('Request without a signature is rejected', 'reject', () => send(null),
      'Treat a missing signature header as invalid and answer 401.');
    if (input.scheme === 'stripe') {
      await check('Event signed 10 minutes ago is rejected', 'reject', () => send(sign(body, input.secret, Math.floor(Date.now() / 1000) - 600)),
        'Compare the t= timestamp with your clock and refuse old events.');
    }
  }
  return { passed: checks.filter((c) => c.pass).length, total: checks.length, checks };
}
