#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { createApp } from './server.js';
import { audit } from './audit.js';
const HELP = `HookSight - catch, inspect, verify and replay webhooks on your machine.

Usage: hooksight [options]
       hooksight audit <file> --url <url>   Test your app with a saved webhook
                                            (secret is read from WEBHOOK_SECRET)

  -p, --port <n>       Port (default 4000)
      --host <ip>      Address to listen on (default 127.0.0.1)
  -f, --forward <url>  Also send every webhook to this URL
  -s, --save <file>    Keep requests in this file between runs
      --max <n>        How many requests to keep (default 200)
  -h, --help           Show this help
  -v, --version        Show the version`;
function fail(message) {
    console.error(`hooksight: ${message}`);
    process.exit(1);
}
function number(value, name, min, max) {
    const n = Number(value);
    if (!Number.isInteger(n) || n < min || n > max)
        fail(`${name} must be a number from ${min} to ${max}`);
    return n;
}
async function runAudit(args) {
    const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { url: { type: 'string' } } });
    const [file] = positionals;
    if (!file || !values.url)
        fail('usage: hooksight audit <file> --url <url>');
    const secret = process.env.WEBHOOK_SECRET;
    if (!secret)
        fail('set the WEBHOOK_SECRET environment variable to the secret your app verifies with');
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    if (saved?.hooksight !== 1)
        fail(`${file} is not a test saved by HookSight`);
    const result = await audit({ request: saved.request, scheme: saved.scheme, header: saved.header, url: values.url, secret });
    for (const c of result.checks)
        console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.status}  ${c.name}${c.fix ? `\n      ${c.fix}` : ''}`);
    console.log(`\n${result.passed}/${result.total} passed`);
    if (result.passed !== result.total)
        process.exitCode = 1;
}
function main() {
    if (process.argv[2] === 'audit') {
        runAudit(process.argv.slice(3)).catch((e) => fail(e.cause?.message || e.message));
        return;
    }
    const { values } = parseArgs({
        options: {
            port: { type: 'string', short: 'p', default: '4000' },
            host: { type: 'string', default: '127.0.0.1' },
            forward: { type: 'string', short: 'f' },
            save: { type: 'string', short: 's' },
            max: { type: 'string', default: '200' },
            help: { type: 'boolean', short: 'h' },
            version: { type: 'boolean', short: 'v' },
        },
    });
    if (values.help)
        return console.log(HELP);
    if (values.version)
        return console.log(JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version);
    const port = number(values.port, '--port', 0, 65535);
    const { server } = createApp({
        forward: values.forward,
        file: values.save,
        max: number(values.max, '--max', 1, 10_000),
        log: (line) => console.log(line),
    });
    server.on('error', (error) => fail(error.code === 'EADDRINUSE'
        ? `port ${port} is already in use. Try another one: hooksight --port ${port < 65535 ? port + 1 : port - 1}`
        : error.message));
    server.listen(port, values.host, () => {
        const address = server.address();
        const actual = typeof address === 'object' && address ? address.port : port;
        console.log(`Dashboard    http://localhost:${actual}\nWebhook URL  http://localhost:${actual}/hooks`);
        if (values.forward)
            console.log(`Forwarding   ${values.forward}`);
    });
}
try {
    main();
}
catch (error) {
    fail(error.message);
}
