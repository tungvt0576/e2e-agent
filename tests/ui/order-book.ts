import { expect, type Page } from '@playwright/test';

export function orderBook(page: Page) {
  const status = page.getByRole('status');
  const table = page.getByRole('table', { name: 'Danh sách lệnh' });
  const ready = () => expect(status).not.toHaveText(/^(|Đang tải)$/);
  return {
    async open() {
      await page.goto('/order-book');
      await ready();
    },
    async filter(symbol: string, orderStatus?: string) {
      await page.getByLabel('Mã chứng khoán').fill(symbol);
      if (orderStatus) await page.getByLabel('Trạng thái').selectOption(orderStatus);
      await page.getByRole('button', { name: 'Tìm kiếm' }).click();
      await ready();
    },
    async clear() {
      await page.getByRole('button', { name: 'Xóa bộ lọc' }).click();
      await ready();
    },
    async next() {
      await page.getByRole('button', { name: 'Trang sau' }).click();
      await ready();
    },
    status: () => status.innerText(),
    title: () => page.getByRole('heading', { level: 1 }).innerText(),
    async rows() {
      const rows = await table.locator('tbody tr').evaluateAll(elements =>
        elements.map(row => Array.from(row.querySelectorAll('td'), cell => cell.textContent ?? '')));
      return rows.map(([orderId, symbol, quantity, status]) => ({ orderId, symbol, quantity: Number(quantity), status }));
    },
  };
}
