// Independent expected values from knowledge/business-rules/order-book.md.
const first = { orderId: 'O-001', symbol: 'AAA', quantity: 100, status: 'OPEN' };
const second = { orderId: 'O-002', symbol: 'BBB', quantity: 200, status: 'FILLED' };
const third = { orderId: 'O-003', symbol: 'AAA', quantity: 400, status: 'FILLED' };
const fourth = { orderId: 'O-004', symbol: 'CCC', quantity: 300, status: 'OPEN' };
const fifth = { orderId: 'O-005', symbol: 'AAA', quantity: 150, status: 'OPEN' };

export const firstPage = [first, second];
export const secondPage = [third, fourth];
export const symbolPage = [first, third];
export const openSymbolPage = [first, fifth];

export function expectedSearch(items: typeof firstPage, page: number, total: number) {
  return { status: 200, body: { code: 'OK', items, page, pageSize: 2, total }, schemaValid: true };
}
