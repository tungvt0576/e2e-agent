import { z } from 'zod';
import { fileURLToPath } from 'node:url';
import { readPlan, type PlanCase } from '../plan.ts';

export const intakeSchema = z.strictObject({
  ticket: z.string().trim().max(3000),
  documents: z.string().trim().max(8000),
  pullRequests: z.string().trim().max(8000),
  requirements: z.string().trim().max(12000),
  additionalPrompt: z.string().trim().max(8000).optional(),
  feature: z.enum(['order-book', 'general']).optional(),
  environment: z.enum(['mock', 'sit']),
}).refine(input => input.ticket || input.documents || input.pullRequests || input.requirements || input.additionalPrompt,
  'Nhập nguồn yêu cầu hoặc prompt bổ sung.');

export type Intake = z.infer<typeof intakeSchema>;

export function buildAgentPrompt(input: Intake) {
  const { additionalPrompt, feature: _legacyFeature, ...sources } = input;
  const context = Object.fromEntries(Object.entries(sources).filter(([, value]) => value));
  return [
    '#e2e-tester',
    '',
    'Dùng hướng dẫn E2E Tester của workspace trong .kiro/steering/e2e-tester.md.',
    'Lập test ở mode PLAN và tạo các tệp trong workspace.',
    'Xem tên MCP/tool trong chỉ dẫn là gợi ý. Chọn trong số công cụ đã cấu hình và được phép, chỉ gọi khi cần thêm ngữ cảnh.',
    'Chỉ dùng thao tác đọc đã được cấp quyền để thu thập thông tin. Ghi rõ công cụ và nguồn thực sự đã dùng.',
    'Tự xác định phạm vi kiểm thử từ nội dung ticket, tài liệu và thay đổi trong PR. Ghi rõ chức năng, luồng cần kiểm thử, lớp UI/API phù hợp và lý do chọn trong criteria.md.',
    'Tự trích tiêu chí nghiệm thu từ Jira, tài liệu, PR hoặc nguồn được cấp. Ghi nguồn cho từng tiêu chí trong criteria.md.',
    'Khi nguồn chưa xác nhận kỳ vọng, ghi tiêu chí dưới dạng đề xuất cần review. Không coi hành vi quan sát từ app hoặc DB là yêu cầu nghiệp vụ.',
    'Nếu có case đã duyệt phù hợp, tạo plan.yaml hợp lệ để chạy và giữ nguyên assertion của chúng.',
    'Với case mới đủ locator, fixture và kỳ vọng có nguồn, tạo tệp Playwright .spec.ts ứng viên trong thư mục nháp ngoài thư mục test chính.',
    'Ghi các case còn thiếu điều kiện trong test-cases.md cùng phần cần xác nhận. Trả đường dẫn các tệp đã tạo.',
    '',
    'Dữ liệu đầu vào để tham chiếu (JSON):',
    JSON.stringify(context, null, 2),
    ...(additionalPrompt ? ['', 'Chỉ dẫn bổ sung của người dùng:', additionalPrompt] : []),
  ].join('\n');
}

const typeLabels = { ui: 'UI', api: 'API', 'cross-layer': 'UI + API' };
const actions: Record<PlanCase['steps'][number]['action'], string> = {
  'browser.navigate': 'Mở sổ lệnh', 'browser.fill': 'Nhập mã chứng khoán', 'browser.select': 'Chọn trạng thái',
  'browser.click': 'Chọn điều khiển', 'browser.read_table': 'Đọc bảng kết quả', 'api.request': 'Gọi API searchOrders',
};
const targetNames: Record<string, string> = {
  'search-button': 'Tìm kiếm', 'clear-button': 'Xóa bộ lọc', 'next-page': 'Trang sau',
};

function describeSteps(entry: PlanCase) {
  return entry.steps.map(step => {
    if (step.action === 'browser.click') return targetNames[step.target];
    if (step.action === 'browser.fill') return actions[step.action] + ' ' + entry.test_data.symbol;
    if (step.action === 'browser.select') return actions[step.action] + ' ' + entry.test_data.status;
    if (step.action === 'api.request') {
      const values = Object.entries(entry.test_data).map(([key, value]) => key + '=' + value);
      return actions[step.action] + (values.length ? ' với ' + values.join(', ') : '');
    }
    return actions[step.action];
  });
}

const baseline = readPlan(fileURLToPath(new URL('../../specs/order-book.yaml', import.meta.url))).plan;

function matchingCases(text: string) {
  const value = text.toLocaleLowerCase('vi');
  if (/đặt lệnh|hủy lệnh|sửa lệnh|\b(?:create|update|delete|cancel|place)\b/i.test(value)) return [];
  const api = /\bapi\b|http|endpoint/.test(value);
  const cross = /đối chiếu|nhất quán|đồng nhất|consisten|ui\s*[+/&-]\s*api|ui.{0,12}api/.test(value);
  const page = /phân trang|chuyển trang|trang sau|pagination|(?:trang|page)\s+\d+/.test(value);
  const empty = /rỗng|không có lệnh|không có kết quả|empty|no results?/.test(value);
  const invalid = /sai định dạng|không hợp lệ|invalid|http 400/.test(value);
  const filter = /bộ lọc|lọc|mã chứng khoán|filter|symbol/.test(value);
  const status = /trạng thái|\bstatus\b|\bopen\b|\bfilled\b/.test(value);
  const symbols = [...text.matchAll(/\b[A-Z]{3}\b/g)].map(match => match[0])
    .filter(symbol => !['API', 'SIT', 'AND', 'GET', 'TST'].includes(symbol));
  const unsupportedSymbol = symbols.some(symbol => symbol !== 'AAA' && symbol !== 'ZZZ');
  const httpStatus = [...value.matchAll(/\b(?:http|status(?: code)?|mã http)\s*[:=]?\s*(\d{3})\b/g)];
  const pageNumbers = [...value.matchAll(/\b(?:trang|page)\s+(\d+)\b/g)];
  const hasExactCount = /\b\d+\s*(?:lệnh|dòng|kết quả|orders?|rows?|items?)\b|\b(?:page ?size|limit|total)\s*[:=]?\s*\d+/iu.test(value);
  if (unsupportedSymbol || (symbols.includes('ZZZ') && !empty) || (symbols.includes('AAA') && empty) ||
    hasExactCount || httpStatus.some(match => match[1] !== (invalid ? '400' : '200')) ||
    pageNumbers.some(match => match[1] !== '2') ||
    /\b(?:500|503|403|404)\b|giảm dần|\bdesc\b|\bfilled\b/.test(value)) return [];
  if (invalid && filter && /\bA1\b/i.test(text) === false && /\b[A-Z]+\d+\b/.test(text)) return [];
  if (cross) return page ? ['OB-13'] : filter && !empty && !status ? ['OB-12'] : [];
  if (invalid) return api ? ['OB-10'] : [];
  if (empty) return api ? ['OB-11'] : ['OB-03'];
  if (/xóa bộ lọc|bỏ bộ lọc|clear.*filter|reset.*filter/.test(value)) return api ? [] : ['OB-04'];
  if (page) return api ? ['OB-09'] : ['OB-06'];
  if (filter && status) return api ? [] : ['OB-05'];
  if (filter) return api ? ['OB-08'] : ['OB-02'];
  if (api && /tìm kiếm|search|\b200\b/.test(value)) return ['OB-07'];
  if (/mở sổ lệnh|hiển thị sổ lệnh|open.*order book/.test(value)) return ['OB-01'];
  return [];
}

type SourceLine = { label: string; text: string };
type ScopedSource = SourceLine & { orderBook: boolean };
const orderBookMention = /sổ\s+lệnh|\border[-\s]+book\b/iu;

function draftFromSource(source: SourceLine, index: number) {
  const text = source.text.replace(/\s+/g, ' ');
  const scenario = /^(?:(?:given|cho trước)\s+(.+?)\s+)?(?:when|khi)\s+(.+?)(?:\s*,\s*|\s+)(?:then|thì)\s+(.+)$/iu.exec(text);
  const arrow = text.split(/\s+(?:→|->|=>)\s+/);
  const action = scenario?.[2] ?? (arrow.length === 2 ? arrow[0] : undefined);
  const expected = scenario?.[3] ?? (arrow.length === 2 ? arrow[1] : text);
  const precondition = scenario?.[1] ?? 'Chuẩn bị dữ liệu và quyền theo yêu cầu.';
  return {
    id: 'DRAFT-' + String(index + 1).padStart(2, '0'), type: 'Đề xuất', source: [source],
    title: (action ?? text).slice(0, 105), runnable: false, expected,
    steps: [precondition, action ?? 'Thực hiện luồng được mô tả trong tiêu chí.', 'Kiểm chứng kết quả với nguồn yêu cầu.'],
  };
}

function sourceLines(input: Intake) {
  const fields = [
    ['Tiêu chí nghiệm thu', input.requirements], ['Jira', input.ticket],
    ['Tài liệu', input.documents], ['Pull request', input.pullRequests],
  ];
  return fields.flatMap(([label, content]) => {
    const records: ScopedSource[] = [];
    let scenario: ScopedSource | undefined;
    let sectionIsOrderBook = false;
    content.split(/\r?\n/).forEach((line, index) => {
      const text = line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim();
      if (scenario && /^(?:when|then|khi|thì)\s/iu.test(text)) {
        scenario.text = (scenario.text + '\n' + text).slice(0, 600);
        scenario.orderBook ||= orderBookMention.test(text);
        return;
      }
      scenario = undefined;
      if (!text || /^https?:\/\/\S+$|^[A-Z][A-Z0-9]+-\d+$/.test(text)) return;
      if (/^#{1,6}\s+/.test(text) || /^(?:sổ\s+lệnh|order[-\s]+book)[:.]?$/iu.test(text)) {
        sectionIsOrderBook = orderBookMention.test(text);
        return;
      }
      if (label !== 'Tiêu chí nghiệm thu' && !/\s/.test(text)) return;
      const source = { label: label + ' · dòng ' + (index + 1), text: text.slice(0, 600),
        orderBook: sectionIsOrderBook || orderBookMention.test(text) };
      records.push(source);
      if (/^(?:given|cho trước|when|khi)\s/iu.test(text)) scenario = source;
    });
    return records;
  }).slice(0, 20);
}

export function generatePlan(input: Intake) {
  const consulted = sourceLines(input);
  const matches = new Map<string, SourceLine[]>();
  const drafts = [];
  for (const source of consulted) {
    const { orderBook, ...reference } = source;
    const ids = orderBook ? matchingCases(reference.text) : [];
    if (!ids.length) drafts.push(draftFromSource(reference, drafts.length));
    for (const id of ids) matches.set(id, [...(matches.get(id) ?? []), reference]);
  }
  const entries = baseline.cases.filter(entry => matches.has(entry.id));
  const cases = [
    ...entries.map(entry => ({
      id: entry.id, type: typeLabels[entry.type], title: entry.title, runnable: true,
      source: matches.get(entry.id) ?? entry.requirement_refs.map(label => ({ label, text: '' })),
      expected: entry.assertions.map(assertion => assertion.expected).join(' · '),
      steps: describeSteps(entry),
    })),
    ...drafts,
  ];
  return { cases, entries, needsSource: consulted.length === 0 };
}

export function library() {
  return baseline.cases.map(entry => ({
    id: entry.id, title: entry.title, type: typeLabels[entry.type], expected: entry.assertions[0].expected,
    steps: describeSteps(entry), source: entry.requirement_refs.map(label => ({ label, text: '' })),
  }));
}

export function runnerPlan(input: Intake, entries: PlanCase[], id: string) {
  return {
    ...baseline,
    plan_id: 'PLAN-WEB-' + id.slice(0, 8).toUpperCase(),
    environment: input.environment,
    objective: 'Kiểm thử Order Book từ dashboard',
    cases: entries,
  };
}
