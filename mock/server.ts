import { readFileSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';
import { mockOrigin, sessionCookie } from '../src/policy.ts';

const orders = [
  { orderId: 'O-001', symbol: 'AAA', quantity: 100, status: 'OPEN' },
  { orderId: 'O-002', symbol: 'BBB', quantity: 200, status: 'FILLED' },
  { orderId: 'O-003', symbol: 'AAA', quantity: 400, status: 'FILLED' },
  { orderId: 'O-004', symbol: 'CCC', quantity: 300, status: 'OPEN' },
  { orderId: 'O-005', symbol: 'AAA', quantity: 150, status: 'OPEN' },
];
const faults = ['none', 'filter', 'business-code', 'ui-mismatch', 'shared-quantity', 'locator', 'fixture-empty'];
const pageSize = 2;

function send(res: ServerResponse, status: number, type: string, body: string) {
  res.writeHead(status, {
    'Content-Type': type, 'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'self'; base-uri 'none'; form-action 'none'",
  });
  res.end(body);
}

function json(res: ServerResponse, status: number, value: unknown) {
  send(res, status, 'application/json; charset=utf-8', JSON.stringify(value));
}

const html = readFileSync(new URL('./order-book.html', import.meta.url), 'utf8');
const script = readFileSync(new URL('./order-book.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('./order-book.css', import.meta.url), 'utf8');

export async function startMock(port: number, fault = 'none') {
  if (!faults.includes(fault)) throw new Error('Unknown synthetic fault');
  if (port !== 0) mockOrigin(port);
  const server = createServer((req, res) => handleRequest(req, res, fault));
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Mock port unavailable');
  return { server, port: address.port };
}

function handleRequest(req: import('node:http').IncomingMessage, res: ServerResponse, fault: string) {
  if (req.method !== 'GET') return json(res, 405, { code: 'READ_ONLY' });
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  if (url.pathname === '/health') {
    return json(res, 200, { buildId: 'order-book-v1', fixtureReady: fault !== 'fixture-empty' });
  }
  if (url.pathname === '/order-book.js') return send(res, 200, 'text/javascript; charset=utf-8', script);
  if (url.pathname === '/order-book.css') return send(res, 200, 'text/css; charset=utf-8', css);
  const hasSession = req.headers.cookie?.split(';').some(cookie =>
    cookie.trim() === sessionCookie.name + '=' + sessionCookie.value);
  if (url.pathname !== '/order-book' && url.pathname !== '/api/orders') {
    return json(res, 404, { code: 'NOT_FOUND' });
  }
  if (!hasSession) return json(res, 401, { code: 'FIXTURE_SESSION_REQUIRED' });
  if (url.pathname === '/order-book') {
    const page = fault === 'locator' ? html.replace('Tìm kiếm', 'Áp dụng') : html;
    return send(res, 200, 'text/html; charset=utf-8', page.replace('data-fault=""', 'data-fault="' + fault + '"'));
  }
  const symbol = url.searchParams.get('symbol');
  const status = url.searchParams.get('status');
  const page = Number(url.searchParams.get('page') ?? 1);
  if (symbol !== null && !/^[A-Z]{3}$/.test(symbol)) return json(res, 400, { code: 'INVALID_SYMBOL' });
  if ((status !== null && !['OPEN', 'FILLED'].includes(status)) || !Number.isSafeInteger(page) || page < 1) {
    return json(res, 400, { code: 'INVALID_FILTER' });
  }
  const fixture = fault === 'fixture-empty' ? [] : orders;
  const matching = fixture.filter(order =>
    (!symbol || fault === 'filter' || order.symbol === symbol) && (!status || order.status === status));
  const first = (page - 1) * pageSize;
  const items = matching.slice(first, first + pageSize).map(order =>
    fault === 'shared-quantity' && order.orderId === 'O-001' ? { ...order, quantity: 999 } : order);
  return json(res, 200, { code: fault === 'business-code' ? 'BUSINESS_ERROR' : 'OK',
    items, page, pageSize, total: matching.length });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { port } = await startMock(Number(process.env.E2E_PORT ?? 4175), process.env.E2E_MOCK_FAULT);
  console.log('Order Book mock listening on ' + mockOrigin(port));
}
