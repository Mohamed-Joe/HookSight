import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request as httpRequest, type Server } from 'node:http';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/server.js';

const servers: Server[] = [];
const listen = async (server: Server) => {
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  servers.push(server);
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
};
after(() => { for (const s of servers) { s.closeAllConnections(); s.close(); } });

const status = (url: string, headers: Record<string, string>) => new Promise<number>((done, reject) => {
  httpRequest(url, { headers }, (res) => { res.resume(); done(res.statusCode ?? 0); }).on('error', reject).end();
});

test('captures, lists, replays, deletes and clears', async () => {
  const seen: string[] = [];
  const target = await listen(createServer((req, res) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => { seen.push(`${req.method} ${req.headers['x-event']} ${data}`); res.writeHead(201).end('ok'); });
  }));
  const file = join(mkdtempSync(join(tmpdir(), 'hs-')), 'requests.json');
  const base = await listen(createApp({ file }).server);

  const sent = await fetch(`${base}/hooks/pay?x=1`, { method: 'POST', headers: { 'x-event': 'paid' }, body: 'hello' });
  const { id } = (await sent.json()) as { id: string };
  const list = (await (await fetch(`${base}/api/requests`)).json()) as any[];
  assert.equal(list.length, 1);
  assert.deepEqual(list[0].query, { x: '1' });
  assert.equal(Buffer.from(list[0].body, 'base64').toString(), 'hello');
  assert.match(readFileSync(file, 'utf8'), /paid/);

  const replayed = await (await fetch(`${base}/api/requests/${id}/replay`, { method: 'POST', body: JSON.stringify({ url: target }) })).json() as any;
  assert.equal(replayed.status, 201);
  assert.deepEqual(seen, ['POST paid hello']);

  const bad = await fetch(`${base}/api/requests/${id}/replay`, { method: 'POST', body: JSON.stringify({ url: 'file:///etc/passwd' }) });
  assert.equal(bad.status, 502);

  assert.equal((await fetch(`${base}/api/requests/${id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await fetch(`${base}/api/requests/${id}`)).status, 404);
  await fetch(`${base}/hooks`, { method: 'POST' });
  await fetch(`${base}/api/requests`, { method: 'DELETE' });
  assert.deepEqual(await (await fetch(`${base}/api/requests`)).json(), []);
});

test('keeps only the newest requests and refuses large bodies', async () => {
  const { server, store } = createApp({ max: 2 });
  const base = await listen(server);
  for (const n of [1, 2, 3]) await fetch(`${base}/hooks/${n}`, { method: 'POST' });
  assert.deepEqual(store.list().map((r) => r.path), ['/hooks/3', '/hooks/2']);
  assert.equal((await fetch(`${base}/hooks`, { method: 'POST', body: 'x'.repeat(1024 * 1024 + 1) })).status, 413);
});

test('dashboard and API reject foreign hosts and origins; hooks stay open', async () => {
  const base = await listen(createApp().server);
  assert.equal(await status(`${base}/api/requests`, { host: 'evil.example' }), 403);
  assert.equal(await status(`${base}/api/requests`, { origin: 'https://evil.example' }), 403);
  assert.equal(await status(`${base}/`, {}), 200);
  assert.equal(await status(`${base}/hooks`, { host: 'my-tunnel.example' }), 200);
});

test('forwarding to itself does not loop', async () => {
  const probe = createServer();
  const base = await listen(probe);
  const port = Number(new URL(base).port);
  await new Promise((r) => probe.close(r));
  const { server, store } = createApp({ forward: `${base}/hooks/again` });
  await new Promise<void>((r) => server.listen(port, '127.0.0.1', r));
  after(() => { server.closeAllConnections(); server.close(); });
  await fetch(`${base}/hooks/start`, { method: 'POST', body: 'x' });
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(store.list().length, 2);
});

test('refuses a save file it cannot write, at startup', () => {
  assert.throws(() => createApp({ file: join(tmpdir(), 'no-such-dir-hooksight', 'x.json') }), /Cannot write/);
});
