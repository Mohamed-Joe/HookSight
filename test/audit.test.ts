import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { createHmac } from 'node:crypto';
import { execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';
import { audit } from '../src/audit.js';
import type { CapturedRequest, Scheme } from '../src/types.js';

const secret = 's3cret';
const servers: Server[] = [];
after(() => { for (const s of servers) { s.closeAllConnections(); s.close(); } });
const hmac = (data: string, enc: 'hex' | 'base64' = 'hex') => createHmac('sha256', secret).update(data).digest(enc);

async function app(ok: (headers: Record<string, any>, body: string) => number): Promise<string> {
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => res.writeHead(ok(req.headers, body)).end());
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  servers.push(server);
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const captured = (name: string, value: string): CapturedRequest => ({
  id: '1', receivedAt: '', method: 'POST', path: '/hooks', query: {}, headers: { [name]: value },
  body: Buffer.from('{"a":1}').toString('base64'), size: 7,
});

const strict: Record<Scheme, [string, (h: any, b: string) => boolean]> = {
  github: ['x-hub-signature-256', (h, b) => h['x-hub-signature-256'] === `sha256=${hmac(b)}`],
  shopify: ['x-shopify-hmac-sha256', (h, b) => h['x-shopify-hmac-sha256'] === hmac(b, 'base64')],
  hmac: ['x-signature', (h, b) => h['x-signature'] === hmac(b)],
  stripe: ['stripe-signature', (h, b) => {
    const m = /^t=(\d+),v1=(\w+)$/.exec(h['stripe-signature'] ?? '');
    return !!m && hmac(`${m[1]}.${b}`) === m[2] && Date.now() / 1000 - Number(m[1]) < 300;
  }],
};

test('a correct app passes every check, for every provider', async () => {
  for (const scheme of Object.keys(strict) as Scheme[]) {
    const [name, valid] = strict[scheme];
    const url = await app((h, b) => (valid(h, b) ? 200 : 401));
    const result = await audit({ request: captured(name, hmac('x')), url, scheme, secret, header: name });
    assert.equal(result.passed, result.total, scheme);
    assert.equal(result.total, scheme === 'stripe' ? 6 : 5);
  }
});

test('an app that never checks signatures is caught', async () => {
  const url = await app(() => 200);
  const result = await audit({ request: captured('x-hub-signature-256', 'sha256=0'), url, scheme: 'github', secret });
  assert.deepEqual(result.checks.map((c) => c.pass), [true, true, false, false, false]);
});

test('an app that crashes on a missing signature is caught', async () => {
  const url = await app((h, b) => (!h['x-hub-signature-256'] ? 500 : strict.github[1](h, b) ? 200 : 401));
  const result = await audit({ request: captured('x-hub-signature-256', 'sha256=0'), url, scheme: 'github', secret });
  assert.equal(result.passed, 4);
  assert.match(result.checks[4]!.fix, /crashed/);
});

test('the saved test runs from the command line and sets the exit code', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'hs-')), 't.json');
  writeFileSync(file, JSON.stringify({ hooksight: 1, scheme: 'github', request: captured('x-hub-signature-256', 'sha256=0') }));
  const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
  const run = (url: string) => new Promise<number>((done) => {
    execFile(process.execPath, [cli, 'audit', file, '--url', url], { env: { ...process.env, WEBHOOK_SECRET: secret } }, (e) => done(e ? Number(e.code) : 0));
  });
  assert.equal(await run(await app((h, b) => (strict.github[1](h, b) ? 200 : 401))), 0);
  assert.equal(await run(await app(() => 200)), 1);
});
