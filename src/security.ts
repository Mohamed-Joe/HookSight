import type { IncomingMessage } from 'node:http';

const LOCAL_NAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * The dashboard and API are for the person at this computer only:
 * the connection must be loopback, the Host must be a local name (stops DNS
 * rebinding and public tunnels), and a browser Origin must be this server.
 */
export function isOwner(req: IncomingMessage): boolean {
  const address = req.socket.remoteAddress ?? '';
  if (!(address === '::1' || address.startsWith('127.') || address.startsWith('::ffff:127.'))) return false;
  const host = req.headers.host ?? '';
  if (!LOCAL_NAMES.has(host.replace(/:\d+$/, '').toLowerCase())) return false;
  const origin = req.headers.origin;
  return !origin || origin === `http://${host}`;
}
