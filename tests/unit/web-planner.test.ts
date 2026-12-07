import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAgentPrompt, generatePlan, intakeSchema } from '../../src/web/planner.ts';

const input = intakeSchema.parse({
  ticket: 'ORD-142\nhttps://example.invalid/browse/ORD-149',
  documents: 'https://example.invalid/docs/requirements',
  pullRequests: 'https://example.invalid/pull/142',
  requirements: '',
  feature: 'order-book',
  environment: 'mock',
});

test('link-only intake proposes the known library without claiming to have read ticket contents', () => {
  const plan = generatePlan(input);
  assert.equal(plan.usesLibrary, true);
  assert.equal(plan.entries.length, 13);
  assert.equal(plan.cases[0].source[0].label, 'OB-AC-01');
});

test('derives a subset and preserves source text, leaving unsupported behavior as a draft', () => {
  const plan = generatePlan({ ...input, requirements: 'API phân trang trả về đúng metadata.\nĐặt lệnh mới qua API.' });
  assert.deepEqual(plan.entries.map(entry => entry.id), ['OB-09']);
  assert.equal(plan.cases[0].source[0].text, 'API phân trang trả về đúng metadata.');
  assert.equal(plan.cases[1].runnable, false);
});

test('proposed scenarios for another feature cannot select Order Book automation', () => {
  const plan = generatePlan({ ...input, feature: 'general', requirements: 'API phân trang trả về đúng metadata.' });
  assert.deepEqual(plan.entries, []);
  assert.equal(plan.cases[0].runnable, false);
});

test('groups a BDD criterion into one scenario with explicit setup, action and expectation', () => {
  const plan = generatePlan({ ...input, feature: 'general',
    requirements: 'Given a signed-in user\nWhen the user opens settings\nThen the email address appears' });
  assert.equal(plan.cases.length, 1);
  assert.deepEqual(plan.cases[0].steps.slice(0, 2), ['a signed-in user', 'the user opens settings']);
  assert.equal(plan.cases[0].expected, 'the email address appears');
});

test('keeps explicit expectations outside the fixture as drafts', () => {
  const plan = generatePlan({ ...input, requirements: [
    'API phân trang trả về trang 3.',
    'API phân trang trả tối đa 10 lệnh.',
    'API tìm kiếm trả HTTP 201.',
    'API lọc theo mã AAA trả về 7 lệnh.',
  ].join('\n') });
  assert.deepEqual(plan.entries, []);
  assert.equal(plan.cases.length, 4);
});

test('accepts prompt-only intake without treating tool guidance as a business requirement', () => {
  const prompt = 'Mở sổ lệnh. Dùng Jira MCP hoặc DB MCP nếu thiếu ngữ cảnh.';
  const request = intakeSchema.parse({ ...input, ticket: '', documents: '', pullRequests: '',
    requirements: '', additionalPrompt: prompt });
  const plan = generatePlan(request);
  assert.equal(plan.usesLibrary, false);
  assert.deepEqual(plan.cases, []);
  assert.match(buildAgentPrompt(request), /^\$e2e-tester/);
  assert.ok(buildAgentPrompt(request).endsWith(prompt));
});

test('exports references and user guidance while keeping reviewed case matching unchanged', () => {
  const request = { ...input, requirements: 'API phân trang trả về đúng metadata.',
    additionalPrompt: 'DB MCP giúp xác nhận fixture nếu cần.' };
  assert.deepEqual(generatePlan(request).entries.map(entry => entry.id), ['OB-09']);
  const handoff = buildAgentPrompt(request);
  assert.match(handoff, /ORD-142/);
  assert.match(handoff, /chỉ gọi khi cần/);
  assert.ok(handoff.endsWith(request.additionalPrompt));
});
