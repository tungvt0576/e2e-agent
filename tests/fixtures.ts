import { expect, test as base, type TestInfo } from '@playwright/test';
import { z } from 'zod';
import { limits, mockOrigin, orderBookPolicy, sessionCookie } from '../src/policy.ts';

const origin = mockOrigin(Number(process.env.E2E_PORT ?? 4175));
const policy = orderBookPolicy(origin);

export const order = z.strictObject({
  orderId: z.string(), symbol: z.string(), quantity: z.number().int().nonnegative(), status: z.enum(['OPEN', 'FILLED']),
});
const searchResult = z.strictObject({
  code: z.literal('OK'), items: z.array(order), page: z.number().int().positive(),
  pageSize: z.literal(2), total: z.number().int().nonnegative(),
});
export type Order = z.infer<typeof order>;

type Search = (params?: { symbol?: string; status?: string; page?: number }) =>
  Promise<{ status: number; body: unknown }>;

const storageState = {
  cookies: [{
    ...sessionCookie, domain: '127.0.0.1', path: '/', expires: -1, httpOnly: true, secure: false,
    sameSite: 'Strict' as const,
  }],
  origins: [],
};

export const test = base.extend<{ budget: () => void; search: Search }>({
  storageState,
  budget: async ({}, use) => {
    let requestCount = 0;
    await use(() => {
      requestCount += 1;
      if (requestCount > limits.requestsPerCase) throw new Error('Request budget exceeded');
    });
  },
  context: async ({ context, budget }, use) => {
    const rejected: string[] = [];
    await context.routeWebSocket('**/*', socket => {
      rejected.push('WebSocket');
      void socket.close();
    });
    await context.route('**/*', async route => {
      const request = route.request();
      try {
        budget();
        if (policy.browserAllowed(request.method(), request.url())) {
          const response = await route.fetch({ maxRedirects: 0, maxRetries: 0, timeout: 5000 });
          try {
            if (response.status() < 300 || response.status() >= 400) {
              return await route.fulfill({ response });
            }
            rejected.push('Redirect denied by the mock policy');
          } finally {
            await response.dispose();
          }
        } else {
          rejected.push('Request outside the mock policy');
        }
      } catch (error) {
        rejected.push(error instanceof Error ? error.message : 'Mock request failed');
      }
      await route.abort('blockedbyclient');
    });
    await use(context);
    expect(rejected).toEqual([]);
  },
  search: async ({ request, budget }, use, info) => {
    await use(async (params = {}) => {
      budget();
      const response = await request.get(policy.operationUrl('searchOrders'), {
        params, maxRedirects: 0, maxRetries: 0, timeout: 5000,
      });
      const status = response.status();
      const raw: unknown = await response.json().catch(() => null);
      await info.attach('api-response-redacted', {
        contentType: 'application/json',
        body: JSON.stringify({ status, body: redactResponse(raw) }),
      });
      await response.dispose();
      return { status, body: raw };
    });
  },
});

function redactResponse(raw: unknown) {
  const allowedRow = z.object({
    orderId: z.string().regex(/^O-\d{3}$/), symbol: z.string().regex(/^[A-Z]{3}$/),
    quantity: z.number().int(), status: z.enum(['OPEN', 'FILLED']),
  });
  const projected = z.object({
    code: z.enum(['OK', 'INVALID_SYMBOL', 'BUSINESS_ERROR', 'INVALID_FILTER', 'FIXTURE_SESSION_REQUIRED']),
    items: z.array(allowedRow).optional(), page: z.number().optional(),
    pageSize: z.number().optional(), total: z.number().optional(),
  }).safeParse(raw);
  return projected.success ? projected.data : { redacted: true };
}

export function validSearch(body: unknown) {
  return searchResult.safeParse(body).success;
}

export async function verify(info: TestInfo, source: string, actual: unknown, expected: unknown) {
  const evidence = { id: 'A01', source, actual, expected, status: 'PASS' };
  try {
    expect(actual).toEqual(expected);
  } catch (error) {
    evidence.status = 'FAIL';
    throw error;
  } finally {
    await info.attach('assertion-A01', { contentType: 'application/json', body: JSON.stringify(evidence) });
  }
}
