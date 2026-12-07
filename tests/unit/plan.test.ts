import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';
import { reviewedCases, validatePlan } from '../../src/plan.ts';

const fixture = () => parse(readFileSync('specs/order-book.yaml', 'utf8'));

test('accepts the reviewed Order Book plan', () => {
  assert.equal(validatePlan(fixture()).cases.length, 13);
});

test('rejects a missing oracle and unknown requirement', () => {
  const plan = fixture();
  plan.cases[0].assertions[0].source = '';
  assert.throws(() => validatePlan(plan));
  plan.cases[0].assertions[0].source = 'OTHER';
  assert.throws(() => validatePlan(plan));
});

test('rejects duplicate IDs, write risk and invalid references', () => {
  const duplicate = fixture();
  duplicate.cases.push(duplicate.cases[0]);
  assert.throws(() => validatePlan(duplicate), /duplicate/i);
  const mutation = fixture();
  mutation.cases[0].risk_level = 'write';
  assert.throws(() => validatePlan(mutation));
  const missing = fixture();
  missing.cases[0].assertions[0].actual = 'undefined_step';
  assert.throws(() => validatePlan(missing), /reference/i);
});

test('rejects unknown operation IDs, raw browser URLs and extra fields', () => {
  const api = fixture();
  api.cases.find((entry: { id: string }) => entry.id === 'OB-07').steps[0].operation_id = 'transferOrder';
  assert.throws(() => validatePlan(api));
  const ui = fixture();
  ui.cases[0].steps[0].target = 'https://example.invalid';
  assert.throws(() => validatePlan(ui));
  ui.cases[0].steps[0].target = 'order-book-page';
  ui.cases[0].steps[0].url = 'https://example.invalid';
  assert.throws(() => validatePlan(ui));
});

test('reviews the exact case contract while allowing a subset', () => {
  const baseline = validatePlan(fixture());
  const draft = fixture();
  draft.cases = draft.cases.slice(0, 2);
  draft.cases[1].assertions[0].expected = 'A changed oracle';
  const approved = reviewedCases(validatePlan(draft), baseline);
  assert.deepEqual(approved.map(item => item.id), ['OB-01']);
});
