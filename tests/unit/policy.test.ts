import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mockOrigin, orderBookPolicy } from '../../src/policy.ts';

const origin = mockOrigin(4175);
const policy = orderBookPolicy(origin);

test('allows the registered read-only routes', () => {
  assert.equal(policy.browserAllowed('GET', origin + '/order-book'), true);
  assert.equal(policy.browserAllowed('GET', origin + '/api/orders?symbol=AAA'), true);
  assert.equal(policy.operationUrl('searchOrders'), origin + '/api/orders');
});

test('denies writes, external origins, raw operation URLs and unknown paths', () => {
  assert.equal(policy.browserAllowed('POST', origin + '/api/orders'), false);
  assert.equal(policy.browserAllowed('GET', 'https://example.invalid/api/orders'), false);
  assert.equal(policy.browserAllowed('GET', origin + '/other'), false);
  assert.throws(() => policy.operationUrl(origin + '/api/orders'));
  assert.throws(() => orderBookPolicy('https://example.invalid'));
  assert.throws(() => mockOrigin(70000));
});

test('enforces exact origin and rejects embedded credentials', () => {
  assert.equal(policy.browserAllowed('GET', 'http://user@127.0.0.1:4175/order-book'), false);
  assert.equal(policy.browserAllowed('GET', 'http://127.0.0.1:4176/order-book'), false);
});
