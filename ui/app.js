const $ = (id) => document.getElementById(id);
let requests = [];
let selected = null;
let timer;

function toast(message) {
  $('toast').textContent = message;
  clearTimeout(timer);
  timer = setTimeout(() => ($('toast').textContent = ''), 3000);
}

async function api(path, method = 'GET', data) {
  const response = await fetch(path, { method, body: data && JSON.stringify(data) });
  const json = await response.json();
  if (!response.ok) throw new Error(json.error);
  return json;
}

const decode = (base64) => new TextDecoder().decode(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));

function pretty(text) {
  try { return JSON.stringify(JSON.parse(text), null, 2); } catch { return text; }
}

// Webhook content is untrusted: it is only ever placed with textContent.
function element(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function fill(table, data) {
  table.replaceChildren(...Object.entries(data).map(([key, value]) => {
    const row = document.createElement('tr');
    row.append(element('td', key), element('td', value));
    return row;
  }));
}

function renderList() {
  $('empty').hidden = requests.length > 0;
  $('list').replaceChildren(...requests.map((request) => {
    const button = document.createElement('button');
    button.append(element('span', request.method, 'method'), request.path,
      element('small', `${new Date(request.receivedAt).toLocaleTimeString()} · ${request.size} bytes`));
    button.setAttribute('aria-current', String(request.id === selected));
    button.onclick = () => select(request.id);
    const item = document.createElement('li');
    item.append(button);
    return item;
  }));
}

function renderDetail() {
  const request = requests.find((r) => r.id === selected);
  $('detail').hidden = !request;
  if (!request) return;
  $('title').textContent = `${request.method} ${request.path}`;
  $('meta').textContent = `${new Date(request.receivedAt).toLocaleString()} · ${request.size} bytes`;
  $('body').textContent = pretty(decode(request.body)) || '(empty)';
  fill($('headers'), request.headers);
  fill($('query'), request.query);
  $('query-title').hidden = Object.keys(request.query).length === 0;
}

function select(id) {
  if (id !== selected) {
    for (const output of document.querySelectorAll('output')) output.textContent = '';
    $('checks').replaceChildren();
  }
  selected = id;
  renderList();
  renderDetail();
}

async function load() {
  requests = await api('/api/requests');
  if (!requests.some((r) => r.id === selected)) selected = requests[0]?.id ?? null;
  renderList();
  renderDetail();
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast('Copy failed. Select the text and copy it.'); }
}

const quote = (value) => `'${value.replaceAll("'", `'\\''`)}'`;

function toCurl(request) {
  const skip = ['host', 'content-length', 'connection'];
  const query = new URLSearchParams(request.query).toString();
  const lines = [`curl -X ${quote(request.method)} ${quote(location.origin + request.path + (query ? `?${query}` : ''))}`];
  for (const [key, value] of Object.entries(request.headers)) if (!skip.includes(key)) lines.push(`-H ${quote(`${key}: ${value}`)}`);
  if (request.size) lines.push(`--data-binary ${quote(decode(request.body))}`);
  return lines.join(' \\\n  ');
}

async function submit(form, action, show) {
  const output = form.querySelector('output');
  output.className = '';
  output.textContent = 'Working';
  try {
    const result = await api(`/api/requests/${selected}/${action}`, 'POST', Object.fromEntries(new FormData(form)));
    const [ok, text] = show(result);
    output.className = ok ? 'ok' : 'bad';
    output.textContent = text;
  } catch (error) {
    output.className = 'bad';
    output.textContent = error.message;
  }
}

$('hook').textContent = `${location.origin}/hooks`;
$('copy-url').onclick = () => copy($('hook').textContent);
$('curl').onclick = () => copy(toCurl(requests.find((r) => r.id === selected)));
$('delete').onclick = () => api(`/api/requests/${selected}`, 'DELETE').catch((e) => toast(e.message));
$('clear').onclick = () => { if (confirm('Delete all captured requests?')) api('/api/requests', 'DELETE').catch((e) => toast(e.message)); };
$('test').onclick = () => fetch('/hooks/test?source=dashboard', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ event: 'test', message: 'Hello from HookSight' }),
}).catch((e) => toast(e.message));
$('verify').elements.scheme.onchange = (e) => ($('header-field').hidden = e.target.value !== 'hmac');
$('verify').onsubmit = (e) => { e.preventDefault(); submit(e.target, 'verify', (r) => [r.valid, r.reason]); };
$('replay').onsubmit = (e) => { e.preventDefault(); submit(e.target, 'replay', (r) => [r.status < 400, `${r.status} in ${r.ms} ms\n${r.body}`]); };

$('audit').elements.scheme.onchange = (e) => ($('audit').querySelector('.custom').hidden = e.target.value !== 'hmac');
$('audit').onsubmit = (e) => {
  e.preventDefault();
  $('checks').replaceChildren();
  submit(e.target, 'audit', (r) => {
    $('checks').replaceChildren(...r.checks.map((c) => {
      const item = element('li', '', c.pass ? 'pass' : 'fail');
      item.append(element('b', c.pass ? 'PASS' : 'FAIL'), element('span', `${c.name} (answered ${c.status})`), element('small', c.fix));
      return item;
    }));
    return [r.passed === r.total, `${r.passed} of ${r.total} checks passed`];
  });
};
$('save-test').onclick = () => {
  const request = requests.find((r) => r.id === selected);
  const form = $('audit').elements;
  const scheme = form.scheme.value;
  const signature = { github: 'x-hub-signature-256', stripe: 'stripe-signature', shopify: 'x-shopify-hmac-sha256' }[scheme] ?? form.header.value.toLowerCase();
  if (!request.headers[signature]) return toast('Not saved: this request has no signature header for that provider.');
  const headers = { ...request.headers };
  for (const key of ['authorization', 'cookie', 'proxy-authorization', 'x-api-key', 'host']) delete headers[key];
  const { method, path, query, body } = request;
  const saved = { hooksight: 1, scheme, header: form.header.value, request: { method, path, query, headers, body } };
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(saved, null, 2)], { type: 'application/json' }));
  link.download = 'webhook-test.json';
  link.click();
  URL.revokeObjectURL(link.href);
  toast('Saved. The secret is not in the file; check the body for private data before committing.');
};

const events = new EventSource('/api/events');
events.onmessage = () => { $('live').textContent = 'Live'; $('live').className = 'on'; load().catch((e) => toast(e.message)); };
events.onerror = () => { $('live').textContent = 'Reconnecting'; $('live').className = ''; };
