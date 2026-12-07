import { test, verify, validSearch } from '../fixtures.ts';
import { expectedSearch, firstPage, secondPage, symbolPage } from '../oracle.ts';

test('OB-07 searches through the API', async ({ search }, info) => {
  const result = await search();
  await verify(info, 'OB-API-01', { ...result, schemaValid: validSearch(result.body) }, expectedSearch(firstPage, 1, 5));
});

test('OB-08 filters API rows by symbol', async ({ search }, info) => {
  const result = await search({ symbol: 'AAA' });
  await verify(info, 'OB-AC-02', { ...result, schemaValid: validSearch(result.body) }, expectedSearch(symbolPage, 1, 3));
});

test('OB-09 checks API pagination metadata', async ({ search }, info) => {
  const result = await search({ page: 2 });
  await verify(info, 'OB-API-01', { ...result, schemaValid: validSearch(result.body) }, expectedSearch(secondPage, 2, 5));
});

test('OB-10 checks the invalid symbol response', async ({ search }, info) => {
  await verify(info, 'OB-API-02', await search({ symbol: 'A1' }), { status: 400, body: { code: 'INVALID_SYMBOL' } });
});

test('OB-11 checks the API empty result', async ({ search }, info) => {
  const result = await search({ symbol: 'ZZZ' });
  await verify(info, 'OB-AC-03', { ...result, schemaValid: validSearch(result.body) }, expectedSearch([], 1, 0));
});
