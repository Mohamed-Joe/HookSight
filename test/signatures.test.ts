import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { verify } from '../src/signatures.js';

const body = Buffer.from('{"a":1}');
const sign = (data: string | Buffer, encoding: 'hex' | 'base64') => createHmac('sha256', 's3cret').update(data).digest(encoding);
const base = { secret: 's3cret', body };

test('GitHub: accepts the right signature, rejects a changed body', () => {
  const headers = { 'x-hub-signature-256': `sha256=${sign(body, 'hex')}` };
  assert.equal(verify({ ...base, scheme: 'github', headers }).valid, true);
  assert.equal(verify({ ...base, scheme: 'github', headers, body: Buffer.from('{"a":2}') }).valid, false);
});

test('Stripe: checks timestamp.body and notes old events', () => {
  const headers = { 'stripe-signature': `t=1000,v1=${sign('1000.{"a":1}', 'hex')}` };
  assert.equal(verify({ ...base, scheme: 'stripe', headers, now: 1_000_000 }).valid, true);
  assert.match(verify({ ...base, scheme: 'stripe', headers, now: 9_000_000 }).reason, /old/);
});

test('Shopify and generic HMAC', () => {
  assert.equal(verify({ ...base, scheme: 'shopify', headers: { 'x-shopify-hmac-sha256': sign(body, 'base64') } }).valid, true);
  assert.equal(verify({ ...base, scheme: 'hmac', header: 'X-Sig', headers: { 'x-sig': sign(body, 'hex') } }).valid, true);
});

test('explains missing input', () => {
  assert.match(verify({ ...base, scheme: 'github', headers: {} }).reason, /no "x-hub/);
  assert.match(verify({ ...base, secret: '', scheme: 'github', headers: {} }).reason, /secret/);
});

test("matches the test vector published in GitHub's webhook documentation", () => {
  const result = verify({
    scheme: 'github',
    secret: "It's a Secret to Everybody",
    headers: { 'x-hub-signature-256': 'sha256=757107ea0eb2509fc211221cce984b8a37570b6d7586c22c46f4379c8b043e17' },
    body: Buffer.from('Hello, World!'),
  });
  assert.equal(result.valid, true);
});
