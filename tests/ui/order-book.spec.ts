import { test, verify } from '../fixtures.ts';
import { firstPage, secondPage, symbolPage, openSymbolPage } from '../oracle.ts';
import { orderBook } from './order-book.ts';

test('OB-01 opens the order book', async ({ page }, info) => {
  const book = orderBook(page);
  await book.open();
  await verify(info, 'OB-AC-01', { title: await book.title(), status: await book.status(), rows: await book.rows() },
    { title: 'Sổ lệnh', status: 'Trang 1 · 5 lệnh', rows: firstPage });
});

test('OB-02 filters by symbol', async ({ page }, info) => {
  const book = orderBook(page);
  await book.open();
  await book.filter('AAA');
  await verify(info, 'OB-AC-02', await book.rows(), symbolPage);
});

test('OB-03 displays the empty state', async ({ page }, info) => {
  const book = orderBook(page);
  await book.open();
  await book.filter('ZZZ');
  await verify(info, 'OB-AC-03', { status: await book.status(), rows: await book.rows() },
    { status: 'Không có lệnh', rows: [] });
});

test('OB-04 clears the filter', async ({ page }, info) => {
  const book = orderBook(page);
  await book.open();
  await book.filter('AAA');
  await book.clear();
  await verify(info, 'OB-AC-02', { status: await book.status(), rows: await book.rows() },
    { status: 'Trang 1 · 5 lệnh', rows: firstPage });
});

test('OB-05 combines symbol and status', async ({ page }, info) => {
  const book = orderBook(page);
  await book.open();
  await book.filter('AAA', 'OPEN');
  await verify(info, 'OB-AC-02', await book.rows(), openSymbolPage);
});

test('OB-06 paginates without duplicate rows', async ({ page }, info) => {
  const book = orderBook(page);
  await book.open();
  const first = await book.rows();
  await book.next();
  const second = await book.rows();
  const overlap = second.filter(row => first.some(previous => previous.orderId === row.orderId));
  await verify(info, 'OB-AC-01', { status: await book.status(), rows: second, overlap },
    { status: 'Trang 2 · 5 lệnh', rows: secondPage, overlap: [] });
});
