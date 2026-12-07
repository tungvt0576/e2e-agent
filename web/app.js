const get = id => document.getElementById(id);
const form = get('plan-form');
const statusLabels = {
  PASS: 'PASS', FAIL: 'FAIL', BLOCKED: 'BLOCKED', NOT_RUN: 'NOT RUN',
  NEEDS_REVIEW: 'CẦN REVIEW', ERROR: 'ERROR', RUNNING: 'ĐANG CHẠY',
};
const dateFormatter = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
let draft;
let runs = [];
let poll;
let library;
let navigation = 0;
let listVersion = 0;

function node(tag, className = '', text = '') {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== '') element.textContent = text;
  return element;
}

function link(title, href, className) {
  const anchor = node('a', className, title);
  anchor.href = href;
  return anchor;
}

function chip(text, status) {
  return node('span', status ? 'tag ' + status.toLowerCase() : 'tag', text);
}

function setMessage(id, text = '') {
  const target = get(id);
  target.hidden = !text;
  target.textContent = text;
}

async function request(path, input) {
  const response = await fetch(path, input === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
  });
  const output = await response.json();
  if (!response.ok) throw new Error(output.error || 'Yêu cầu chưa thành công.');
  return output;
}

function empty(title, description, compact = false) {
  const box = node('div', compact ? 'empty small' : 'empty');
  const icon = node('span', '', '◷');
  icon.setAttribute('aria-hidden', 'true');
  box.append(icon, node('strong', '', title), node('p', '', description));
  return box;
}

function overall(item) {
  if (item.state === 'running') return 'RUNNING';
  if (item.state === 'error' || item.counts?.ERROR) return 'ERROR';
  if (item.counts?.FAIL) return 'FAIL';
  if (item.counts?.BLOCKED) return 'BLOCKED';
  if (item.exitCode === 1) return 'ERROR';
  if (item.counts?.NEEDS_REVIEW) return 'NEEDS_REVIEW';
  if (item.counts?.PASS === item.selectedCount) return 'PASS';
  return 'NOT_RUN';
}

function runRow(item) {
  const row = link('', '#run/' + item.id, 'run-entry');
  const caption = node('div');
  const label = item.ticket || 'Order Book';
  caption.append(node('strong', 'run-entry-title', label),
    node('small', '', dateFormatter.format(new Date(item.createdAt)) + ' · ' + item.selectedCount + ' case'));
  const result = overall(item);
  row.append(caption, chip(statusLabels[result], result), node('span', 'subtle', '›'));
  return row;
}

function renderHistory() {
  const recent = get('recent-runs');
  recent.replaceChildren(...(runs.length ? runs.slice(0, 4).map(runRow) :
    [empty('Chưa có lượt chạy', 'Báo cáo sẽ xuất hiện khi bạn chạy test từ plan.', true)]));
  const history = get('history-runs');
  history.replaceChildren(...(runs.length ? runs.map(runRow) :
    [empty('Chưa có lượt chạy', 'Tạo test plan và chạy để xem báo cáo tại đây.')]));
}

async function refreshHistory() {
  const version = ++listVersion;
  try {
    const data = await request('/api/runs');
    if (version !== listVersion) return;
    runs = data.runs;
    get('metric-library').textContent = data.libraryCount;
    get('metric-runs').textContent = runs.length;
    get('metric-pass').textContent = runs.find(item => item.counts)?.counts.PASS ?? '—';
    renderHistory();
  } catch (error) {
    if (version !== listVersion) return;
    const message = () => empty('Không tải được lịch sử', error.message, true);
    get('recent-runs').replaceChildren(message());
    get('history-runs').replaceChildren(message());
  }
}

function block(title, content) {
  const section = node('div');
  section.append(node('h3', '', title), content);
  return section;
}

function toList(tag, values) {
  const list = node(tag);
  list.append(...values.map(value => node('li', '', value)));
  return list;
}

function caseHeader(item, selectable, status) {
  const summary = node('summary');
  if (selectable) {
    const checkbox = node('input', 'case-select');
    checkbox.type = 'checkbox';
    checkbox.value = item.id;
    checkbox.checked = true;
    checkbox.setAttribute('aria-label', 'Chọn ' + item.id);
    checkbox.addEventListener('change', updateRunButton);
    summary.append(checkbox);
  }
  summary.append(node('span', 'case-id', item.id), node('span', 'case-title', item.title));
  if (item.type) summary.append(chip(item.type));
  if (status) summary.append(chip(statusLabels[status] ?? status, status));
  return summary;
}

function planDetails(item) {
  const list = node('div', 'case-body');
  list.append(block('Các bước', toList('ol', item.steps)),
    block('Kết quả mong đợi', node('p', '', item.expected)));
  const sources = item.source.map(source => source.label + (source.text ? ' · ' + source.text : ''));
  if (sources.length) list.append(block('Nguồn yêu cầu', toList('ul', sources)));
  return list;
}

function casePreview(item, isPlan = false) {
  const row = node('details', 'case-row');
  row.append(caseHeader(item, isPlan && item.runnable, isPlan && !item.runnable ? 'NEEDS_REVIEW' : undefined),
    planDetails(item));
  return row;
}

function selection() {
  return Array.from(get('plan-cases').querySelectorAll('input:checked'), el => el.value);
}

function updateRunButton() {
  const total = selection().length;
  const button = get('run-plan');
  button.disabled = total === 0 || button.dataset.busy === 'true';
  button.textContent = total ? '▶ Chạy ' + total + ' case' : 'Chạy case đã chọn';
  const exportButton = get('download-yaml');
  exportButton.disabled = total === 0 || exportButton.dataset.busy === 'true';
}

function draftChanged() {
  draft = undefined;
  get('generated-plan').hidden = true;
  setMessage('form-message');
  setMessage('copy-status');
  get('copy-fallback').hidden = true;
  get('copy-content').value = '';
}

function formInput() {
  return Object.fromEntries(new FormData(form));
}

form.addEventListener('input', draftChanged);
form.addEventListener('submit', async event => {
  event.preventDefault();
  const input = formInput();
  const button = get('generate');
  button.disabled = true;
  setMessage('form-message');
  try {
    const plan = await request('/api/plans', input);
    const currentInput = formInput();
    if (JSON.stringify(input) !== JSON.stringify(currentInput)) return;
    draft = { input, ...plan };
    const ready = plan.cases.filter(item => item.runnable).length;
    const needsReview = plan.cases.length - ready;
    const descriptions = [ready + ' case có automation'];
    if (needsReview) descriptions.push(needsReview + ' case cần review');
    if (input.environment === 'sit') descriptions.push('SIT chưa kết nối. Báo cáo sẽ ghi BLOCKED.');
    get('plan-summary').textContent = descriptions.join(' · ');
    get('plan-cases').replaceChildren(...(plan.cases.length ? plan.cases.map(item => casePreview(item, true)) :
      [empty(plan.needsSource ? 'Chưa có nội dung nguồn' : 'Chưa tạo được case',
        'Sao chép yêu cầu cho Codex để agent đọc nguồn, xác định phạm vi và tạo tệp test.')]));
    setMessage('run-message');
    get('generated-plan').hidden = false;
    get('download-plan').disabled = plan.cases.length === 0;
    updateRunButton();
    get('plan-title').focus();
  } catch (error) {
    setMessage('form-message', error.message);
  } finally {
    button.disabled = false;
  }
});

get('copy-agent-prompt').addEventListener('click', async () => {
  const button = get('copy-agent-prompt');
  const input = formInput();
  button.disabled = true;
  setMessage('form-message');
  setMessage('copy-status');
  try {
    const { prompt } = await request('/api/agent-prompt', input);
    if (JSON.stringify(input) !== JSON.stringify(formInput())) return;
    try {
      await navigator.clipboard.writeText(prompt);
      get('copy-fallback').hidden = true;
      setMessage('copy-status', 'Đã sao chép. Dán vào Codex để lập tiêu chí và tạo tệp test.');
    } catch {
      const content = get('copy-content');
      content.value = prompt;
      get('copy-fallback').hidden = false;
      content.focus();
      content.select();
      setMessage('copy-status', 'Sao chép nội dung đã chọn rồi dán vào Codex.');
    }
  } catch (error) {
    setMessage('form-message', error.message);
  } finally {
    button.disabled = false;
  }
});

get('use-demo').addEventListener('click', () => {
  form.elements.ticket.value = 'ORD-142';
  form.elements.documents.value = 'https://example.invalid/docs/order-book';
  form.elements.pullRequests.value = 'https://example.invalid/pull/142';
  form.elements.requirements.value = [
    'Lọc sổ lệnh theo mã AAA chỉ hiển thị các lệnh AAA.',
    'Bộ lọc sổ lệnh theo mã ZZZ hiển thị trạng thái rỗng.',
    'API phân trang sổ lệnh trả về đúng metadata.',
    'Đối chiếu UI và API sổ lệnh khi lọc theo mã AAA.',
  ].join('\n');
  form.elements.additionalPrompt.value = '';
  form.elements.environment.value = 'mock';
  draftChanged();
  get('generate').focus();
});

function downloadFile(content, type, filename) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const download = link('', url, '');
  download.download = filename;
  download.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

get('download-plan').addEventListener('click', () => {
  if (!draft) return;
  downloadFile(JSON.stringify({ input: draft.input, cases: draft.cases }, null, 2) + '\n',
    'application/json', 'verify-test-plan.json');
});

get('download-yaml').addEventListener('click', async () => {
  if (!draft) return;
  const button = get('download-yaml');
  button.dataset.busy = 'true';
  updateRunButton();
  setMessage('run-message');
  try {
    const { yaml } = await request('/api/plans/export', { input: draft.input, selectedIds: selection() });
    downloadFile(yaml, 'application/yaml', 'verify-test-plan.yaml');
  } catch (error) {
    setMessage('run-message', error.message);
  } finally {
    delete button.dataset.busy;
    updateRunButton();
  }
});

get('run-plan').addEventListener('click', async () => {
  if (!draft) return;
  const button = get('run-plan');
  button.dataset.busy = 'true';
  updateRunButton();
  setMessage('run-message');
  try {
    const job = await request('/api/runs', { input: draft.input, selectedIds: selection() });
    location.hash = 'run/' + job.id;
  } catch (error) {
    setMessage('run-message', error.message);
  } finally {
    delete button.dataset.busy;
    updateRunButton();
  }
});

async function showLibrary(token) {
  const target = get('library-cases');
  if (!library) target.replaceChildren(node('p', 'loading', 'Đang tải thư viện…'));
  try {
    library ??= (await request('/api/library')).cases;
    if (token !== navigation) return;
    target.replaceChildren(...library.map(item => casePreview(item)));
  } catch (error) {
    if (token === navigation) target.replaceChildren(empty('Không tải được thư viện', error.message));
  }
}

function evidenceUrl(job, file) {
  return '/api/runs/' + job.id + '/artifact?file=' + encodeURIComponent(file);
}

function artifactLink(job, file, title, style) {
  const anchor = link(title, evidenceUrl(job, file), style);
  if (file.endsWith('.zip') || file.endsWith('.md') || file.endsWith('.yaml')) {
    anchor.download = file.split('/').at(-1);
  } else {
    anchor.target = '_blank';
    anchor.rel = 'noopener';
  }
  return anchor;
}

function renderArtifacts(job, item) {
  const group = node('div', 'artifact-group');
  for (const file of item.evidenceRefs.filter(file => file !== 'result.json')) {
    if (file.endsWith('.png')) {
      const image = node('img', 'artifact-preview');
      image.src = evidenceUrl(job, file);
      image.loading = 'lazy';
      image.alt = 'Ảnh chụp Playwright ' + item.caseId;
      const anchor = artifactLink(job, file, '', 'artifact-action');
      anchor.setAttribute('aria-label', 'Mở ảnh ' + item.caseId);
      anchor.append(image);
      group.append(anchor);
    } else if (file.startsWith('api-responses/') && file.endsWith('.json')) {
      const response = node('details');
      response.append(node('summary', '', 'API response đã che dữ liệu'));
      const data = node('pre', 'evidence-data');
      response.append(data);
      response.addEventListener('toggle', async () => {
        if (!response.open || data.dataset.loaded) return;
        data.dataset.loaded = 'true';
        data.textContent = 'Đang tải…';
        try {
          data.textContent = JSON.stringify(await request(evidenceUrl(job, file)), null, 2);
        } catch (error) {
          data.textContent = error.message;
          delete data.dataset.loaded;
        }
      });
      group.append(response);
    } else {
      const label = file.endsWith('.zip') ? 'Tải trace Playwright' : 'Tải ngữ cảnh lỗi';
      group.append(artifactLink(job, file, label, 'text-link'));
    }
  }
  if (item.status === 'FAIL') {
    group.append(artifactLink(job, 'bugs/' + item.caseId + '.md', 'Tải báo cáo lỗi', 'text-link'));
  }
  if (!group.children.length) group.append(node('p', 'subtle', item.assertions.length ?
    'Bằng chứng của case nằm trong kết quả assertion ở trên.' : 'Runner chưa ghi tệp bằng chứng cho case này.'));
  return group;
}

function renderCaseResult(job, item) {
  const details = node('details', 'case-row');
  const proposed = job.cases.find(entry => entry.id === item.caseId);
  const summaryItem = { id: item.caseId, title: item.title, type: proposed?.type };
  const body = node('div', 'case-body');
  if (item.reason) body.append(node('p', '', item.reason));
  for (const assertion of item.assertions) {
    const grid = node('div', 'assertion-values');
    for (const [title, value] of [['Kỳ vọng', assertion.expected], ['Thực tế', assertion.actual]]) {
      grid.append(block(title, node('pre', '', JSON.stringify(value, null, 2) ?? '—')));
    }
    body.append(block(assertion.id + ' · ' + assertion.source + ' · ' + assertion.status, grid));
  }
  if (proposed) {
    const source = proposed.source.map(entry => entry.label + (entry.text ? ' · ' + entry.text : ''));
    body.append(block('Nguồn yêu cầu', toList('ul', source)));
  }
  body.append(block('Bằng chứng', renderArtifacts(job, item)));
  details.append(caseHeader(summaryItem, false, item.status), body);
  return details;
}

function runSources(job) {
  const card = node('article', 'card report-header');
  const description = node('dl', 'run-sources');
  const sources = [['Ticket Jira', job.input.ticket], ['Tài liệu liên quan', job.input.documents],
    ['Pull request', job.input.pullRequests], ['Tiêu chí nghiệm thu', job.input.requirements],
    ['Prompt bổ sung', job.input.additionalPrompt]];
  for (const [label, value] of sources.filter(([, value]) => value)) {
    const content = node('dd');
    for (const line of value.split(/\r?\n/)) {
      if (content.childNodes.length) content.append(node('br'));
      const target = URL.canParse(line) ? new URL(line) : undefined;
      if (target && ['http:', 'https:'].includes(target.protocol) && !target.username && !target.password) {
        const anchor = link(line, target.href, 'text-link');
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        content.append(anchor);
      } else {
        content.append(document.createTextNode(line));
      }
    }
    description.append(node('dt', '', label), content);
  }
  if (!description.children.length) return null;
  card.append(node('h2', '', 'Đầu vào lượt chạy'), description);
  return card;
}

function renderReport(job) {
  const target = get('run-detail');
  const headline = node('div', 'page-header');
  const heading = node('div');
  heading.append(node('h1', '', 'Báo cáo kiểm thử'), node('p', '', job.input.ticket.split(/\r?\n/)[0].slice(0, 100) || 'Order Book'));
  headline.append(heading);
  const stack = node('div', 'report-stack');
  const card = node('article', 'card report-header');
  const jobStatus = overall({ ...job, counts: job.report?.counts, selectedCount: job.selected.length });
  const counts = node('div', 'chips');
  counts.append(chip(statusLabels[jobStatus], jobStatus));
  card.append(node('h2', '', job.runId ?? 'Lượt chạy'), node('p', '',
    dateFormatter.format(new Date(job.createdAt)) + ' · ' + (job.input.environment === 'mock' ? 'Mock localhost' : 'SIT') +
    ' · ' + job.selected.length + ' case'), counts);
  if (job.replayOf) card.append(link('Mở lượt chạy gốc', '#run/' + job.replayOf, 'text-link'));
  const actions = node('div', 'actions');
  if (job.report) {
    for (const [status, count] of Object.entries(job.report.counts).filter(([, count]) => count > 0)) {
      counts.append(chip(count + ' ' + statusLabels[status], status));
    }
    card.append(node('p', '', 'Build ' + job.report.buildId));
    actions.append(artifactLink(job, 'report.md', 'Tải báo cáo Markdown', 'button secondary'),
      artifactLink(job, 'result.json', 'Mở JSON kết quả', 'button secondary'),
      artifactLink(job, 'test-plan.yaml', 'Tải plan đã chạy', 'button secondary'));
  } else {
    card.append(node('p', '', job.message || 'Runner đang thực thi. Báo cáo sẽ tự cập nhật khi có kết quả.'));
  }
  if (job.state !== 'running') {
    const replay = node('button', 'button primary', '↻ Chạy lại plan');
    replay.type = 'button';
    const feedback = node('p');
    feedback.setAttribute('role', 'alert');
    replay.addEventListener('click', async () => {
      replay.disabled = true;
      feedback.textContent = '';
      try {
        const next = await request('/api/runs/' + job.id + '/replay', {});
        location.hash = 'run/' + next.id;
      } catch (error) {
        feedback.textContent = error.message;
      } finally {
        replay.disabled = false;
      }
    });
    actions.prepend(replay);
    card.append(actions, feedback);
  }
  stack.append(card);
  if (job.report) {
    const result = node('article', 'card generated');
    const header = node('div', 'section-header');
    header.append(node('h2', '', 'Kết quả từng case'));
    result.append(header);
    const list = node('div', 'case-list');
    list.append(...job.report.cases.map(item => renderCaseResult(job, item)));
    result.append(list);
    stack.append(result);
  }
  const drafts = job.cases.filter(item => !item.runnable);
  if (job.state !== 'running' && drafts.length) {
    const pending = node('article', 'card generated');
    const header = node('div', 'section-header');
    header.append(node('h2', '', 'Case cần review'));
    pending.append(header, ...drafts.map(item => casePreview(item, true)));
    stack.append(pending);
  }
  const sources = runSources(job);
  if (sources) stack.append(sources);
  target.replaceChildren(headline, stack);
}

async function showRun(id, token) {
  try {
    const job = await request('/api/runs/' + encodeURIComponent(id));
    if (token !== navigation) return;
    renderReport(job);
    if (job.state === 'running') poll = setTimeout(() => showRun(id, token), 750);
    else void refreshHistory();
  } catch (error) {
    if (token === navigation) get('run-detail').replaceChildren(empty('Không tải được lượt chạy', error.message));
  }
}

function route() {
  clearTimeout(poll);
  const token = ++navigation;
  const [page, id] = location.hash.slice(1).split('/');
  const view = ['workspace', 'history', 'library', 'run'].includes(page) ? page : 'workspace';
  for (const section of document.querySelectorAll('.view')) section.hidden = section.id !== view;
  for (const item of document.querySelectorAll('[data-nav]')) {
    if (item.dataset.nav === (view === 'run' ? 'history' : view)) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  }
  const labels = { workspace: 'Tạo test plan', history: 'Lịch sử chạy', library: 'Thư viện test', run: 'Báo cáo' };
  get('breadcrumb').textContent = labels[view];
  window.scrollTo({ top: 0 });
  if (view === 'library') void showLibrary(token);
  else if (view === 'run') {
    get('run-detail').replaceChildren(node('p', 'loading', 'Đang tải lượt chạy…'));
    void showRun(id ?? '', token);
  } else void refreshHistory();
}

window.addEventListener('hashchange', route);
route();
