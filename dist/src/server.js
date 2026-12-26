import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { Store } from './store.js';
import { verify } from './signatures.js';
import { audit } from './audit.js';
import { parseTarget, replay } from './replay.js';
import { isOwner } from './security.js';
const MAX_BODY = 1024 * 1024;
const FORWARDED = 'x-hooksight-forwarded';
const ui = (name) => readFileSync(new URL(`../../ui/${name}`, import.meta.url));
const ASSETS = {
    '/': ['text/html; charset=utf-8', ui('index.html')],
    '/app.js': ['text/javascript; charset=utf-8', ui('app.js')],
    '/style.css': ['text/css; charset=utf-8', ui('style.css')],
    '/logo.svg': ['image/svg+xml', ui('logo.svg')],
};
function send(res, status, data, type = 'application/json; charset=utf-8') {
    res.writeHead(status, {
        'content-type': type,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    });
    res.end(Buffer.isBuffer(data) ? data : JSON.stringify(data));
}
async function readBody(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
        size += chunk.length;
        if (size <= MAX_BODY)
            chunks.push(chunk);
    }
    return size > MAX_BODY ? null : Buffer.concat(chunks);
}
export function createApp(options = {}) {
    const store = new Store(options.max, options.file);
    const log = options.log ?? (() => { });
    if (options.forward)
        parseTarget(options.forward);
    const instance = randomUUID();
    async function capture(req, res, url) {
        const body = await readBody(req);
        if (!body)
            return send(res, 413, { error: 'Body is larger than 1 MB.' });
        const headers = {};
        for (const [key, value] of Object.entries(req.headers))
            headers[key] = Array.isArray(value) ? value.join(', ') : value ?? '';
        const request = {
            id: randomUUID(),
            receivedAt: new Date().toISOString(),
            method: req.method ?? 'GET',
            path: url.pathname,
            query: Object.fromEntries(url.searchParams),
            headers,
            body: body.toString('base64'),
            size: body.length,
        };
        store.add(request);
        log(`${request.method} ${request.path} ${request.size} bytes`);
        send(res, 200, { received: true, id: request.id });
        if (options.forward && headers[FORWARDED] === instance) {
            log('  not forwarded again: --forward points back at HookSight');
        }
        else if (options.forward) {
            replay(request, options.forward, { [FORWARDED]: instance }).then((r) => log(`  forwarded: ${r.status} in ${r.ms} ms`), (e) => log(`  forward failed: ${e.cause?.message || e.message}`));
        }
    }
    async function api(req, res, path) {
        const [, , resource, id, action] = path.split('/');
        if (resource === 'events' && req.method === 'GET') {
            res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
            res.write('data: ready\n\n');
            const stop = store.subscribe(() => res.write('data: changed\n\n'));
            res.on('close', stop);
            return;
        }
        if (resource !== 'requests')
            return send(res, 404, { error: 'Not found.' });
        if (!id) {
            if (req.method === 'GET')
                return send(res, 200, store.list());
            if (req.method === 'DELETE') {
                store.clear();
                return send(res, 200, { cleared: true });
            }
            return send(res, 405, { error: 'Method not allowed.' });
        }
        const request = store.get(id);
        if (!request)
            return send(res, 404, { error: 'No request with that id.' });
        if (!action) {
            if (req.method === 'GET')
                return send(res, 200, request);
            if (req.method === 'DELETE') {
                store.remove(id);
                return send(res, 200, { deleted: true });
            }
            return send(res, 405, { error: 'Method not allowed.' });
        }
        if (req.method !== 'POST')
            return send(res, 405, { error: 'Method not allowed.' });
        const raw = await readBody(req);
        let input;
        try {
            input = JSON.parse(raw?.toString() || '{}') ?? {};
        }
        catch {
            return send(res, 400, { error: 'Send JSON.' });
        }
        const text = (key) => (typeof input[key] === 'string' ? input[key] : '');
        if (action === 'verify') {
            const scheme = text('scheme');
            if (!['github', 'stripe', 'shopify', 'hmac'].includes(scheme))
                return send(res, 400, { error: 'Unknown scheme.' });
            return send(res, 200, verify({ scheme, secret: text('secret'), header: text('header'), headers: request.headers, body: Buffer.from(request.body, 'base64') }));
        }
        if (action === 'audit') {
            const scheme = text('scheme');
            if (!['github', 'stripe', 'shopify', 'hmac'].includes(scheme))
                return send(res, 400, { error: 'Unknown scheme.' });
            try {
                return send(res, 200, await audit({ request, url: text('url'), scheme, secret: text('secret'), header: text('header') }));
            }
            catch (error) {
                const e = error;
                return send(res, 502, { error: e.cause?.message || e.message });
            }
        }
        if (action === 'replay') {
            try {
                return send(res, 200, await replay(request, text('url')));
            }
            catch (error) {
                const e = error;
                return send(res, 502, { error: e.cause?.message || e.message });
            }
        }
        send(res, 404, { error: 'Not found.' });
    }
    const server = createServer((req, res) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        const path = url.pathname;
        const run = async () => {
            if (path === '/hooks' || path.startsWith('/hooks/'))
                return capture(req, res, url);
            if (!isOwner(req))
                return send(res, 403, { error: 'The dashboard is only available on this computer. Send webhooks to /hooks.' });
            if (path.startsWith('/api/'))
                return api(req, res, path);
            const asset = ASSETS[path];
            if (asset && req.method === 'GET')
                return send(res, 200, asset[1], asset[0]);
            send(res, 404, { error: 'Not found. Send webhooks to /hooks.' });
        };
        run().catch((error) => {
            log(`error: ${error.message}`);
            if (!res.headersSent)
                send(res, 500, { error: 'Internal error.' });
            else
                res.end();
        });
    });
    return { server, store };
}
