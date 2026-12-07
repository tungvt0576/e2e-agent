import storageState from '../config/mock-storage-state.json' with { type: 'json' };

export const browserTargets = ['order-book-page', 'symbol-filter', 'status-filter',
  'search-button', 'clear-button', 'next-page', 'orders-table'] as const;
export const limits = { cases: 20, caseSeconds: 30, runSeconds: 900, requestsPerCase: 30 } as const;
export const mockAccount = 'mock-readonly';
export const sessionCookie = storageState.cookies[0];

export function mockOrigin(port = 4175) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid mock port');
  return 'http://127.0.0.1:' + port;
}

export function orderBookPolicy(origin: string) {
  const url = new URL(origin);
  if (origin !== mockOrigin(Number(url.port))) throw new Error('Only the local mock profile is wired');
  const paths = new Set(['/order-book', '/order-book.js', '/order-book.css', '/api/orders']);
  return {
    operationUrl(id: string) {
      if (id !== 'searchOrders') throw new Error('Unknown operation ID');
      return origin + '/api/orders';
    },
    browserAllowed(method: string, target: string) {
      const request = URL.parse(target);
      return method === 'GET' && request !== null && request.origin === origin &&
        !request.username && !request.password && paths.has(request.pathname);
    },
  };
}
