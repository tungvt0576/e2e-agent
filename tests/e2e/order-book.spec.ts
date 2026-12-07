import { test, verify, validSearch } from '../fixtures.ts';
import { expectedSearch, secondPage, symbolPage } from '../oracle.ts';
import { orderBook } from '../ui/order-book.ts';

test('OB-12 reconciles filtered UI and API data', async ({ page, search }, info) => {
  const book = orderBook(page);
  await book.open();
  await book.filter('AAA');
  const api = await search({ symbol: 'AAA' });
  await verify(info, 'OB-AC-04', { ui: await book.rows(), api: { ...api, schemaValid: validSearch(api.body) } },
    { ui: symbolPage, api: expectedSearch(symbolPage, 1, 3) });
});

test('OB-13 reconciles UI and API on page two', async ({ page, search }, info) => {
  const book = orderBook(page);
  await book.open();
  await book.next();
  const api = await search({ page: 2 });
  await verify(info, 'OB-AC-04', { ui: await book.rows(), api: { ...api, schemaValid: validSearch(api.body) } },
    { ui: secondPage, api: expectedSearch(secondPage, 2, 5) });
});
