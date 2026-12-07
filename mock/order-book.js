const form = document.querySelector('form');
const rows = document.querySelector('tbody');
const statusText = document.querySelector('[role=status]');
const next = document.querySelector('#next-page');
let page = 1;
let filters = new URLSearchParams();

async function loadOrders() {
  form.querySelectorAll('button').forEach(button => { button.disabled = true; });
  next.disabled = true;
  const query = new URLSearchParams(filters);
  query.set('page', String(page));
  statusText.textContent = 'Đang tải';
  rows.replaceChildren();
  try {
    const response = await fetch('/api/orders?' + query);
    const body = await response.json();
    if (!response.ok || body.code !== 'OK') throw new Error('Unable to load orders');
    for (const order of body.items) {
      const row = rows.insertRow();
      const displayQuantity = document.body.dataset.fault === 'ui-mismatch' && order.orderId === 'O-001'
        ? order.quantity + 1 : order.quantity;
      for (const value of [order.orderId, order.symbol, displayQuantity, order.status]) {
        row.insertCell().textContent = value;
      }
    }
    statusText.textContent = body.total === 0 ? 'Không có lệnh' : 'Trang ' + page + ' · ' + body.total + ' lệnh';
    next.disabled = page * body.pageSize >= body.total;
  } catch {
    statusText.textContent = 'Không thể tải sổ lệnh';
  } finally {
    form.querySelectorAll('button').forEach(button => { button.disabled = false; });
  }
}

form.addEventListener('submit', event => {
  event.preventDefault();
  filters = new URLSearchParams([...new FormData(form)].filter(([, value]) => value !== ''));
  page = 1;
  void loadOrders();
});
form.addEventListener('reset', () => {
  filters = new URLSearchParams();
  page = 1;
  void loadOrders();
});
next.addEventListener('click', () => {
  page += 1;
  void loadOrders();
});
void loadOrders();
