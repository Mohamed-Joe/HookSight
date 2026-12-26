#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { createApp } from './server.js';

const HELP = `HookSight - catch, inspect, verify and replay webhooks on your machine.

Usage: hooksight [options]

  -p, --port <n>       Port (default 4000)
      --host <ip>      Address to listen on (default 127.0.0.1)
  -f, --forward <url>  Also send every webhook to this URL
  -s, --save <file>    Keep requests in this file between runs
      --max <n>        How many requests to keep (default 200)
  -h, --help           Show this help
  -v, --version        Show the version`;

function fail(message: string): never {
  console.error(`hooksight: ${message}`);
  process.exit(1);
}

function number(value: string, name: string, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) fail(`${name} must be a number from ${min} to ${max}`);
  return n;
}

function main(): void {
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
  if (values.help) return console.log(HELP);
  if (values.version) return console.log(JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version);

  const port = number(values.port, '--port', 0, 65535);
  const { server } = createApp({
    forward: values.forward,
    file: values.save,
    max: number(values.max, '--max', 1, 10_000),
    log: (line) => console.log(line),
  });
  server.on('error', (error: NodeJS.ErrnoException) => fail(error.code === 'EADDRINUSE'
    ? `port ${port} is already in use. Try another one: hooksight --port ${port < 65535 ? port + 1 : port - 1}`
    : error.message));
  server.listen(port, values.host, () => {
    const address = server.address();
    const actual = typeof address === 'object' && address ? address.port : port;
    console.log(`Dashboard    http://localhost:${actual}\nWebhook URL  http://localhost:${actual}/hooks`);
    if (values.forward) console.log(`Forwarding   ${values.forward}`);
  });
}

try { main(); } catch (error) { fail((error as Error).message); }
