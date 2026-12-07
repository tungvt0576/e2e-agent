import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readPlan } from '../../src/plan.ts';
import { generateReport, writeJson } from '../../src/report.ts';

const baseline = readPlan('specs/order-book.yaml').plan;
const plan = { ...baseline, cases: baseline.cases.slice(0, 2) };
const reviewed = new Set(plan.cases.map(entry => entry.id));

function runDirectory(cleanup: (fn: () => void) => void) {
  const output = mkdtempSync(join(tmpdir(), 'verify-report-'));
  cleanup(() => rmSync(output, { recursive: true }));
  return output;
}

function recordedCase(id: string, source: string, extra = {}) {
  const body = Buffer.from(JSON.stringify({ id: 'A01', source, expected: true, actual: true, status: 'PASS' }));
  return {
    title: id + ' example',
    tests: [{ results: [{ duration: 10, status: 'passed', attachments: [
      { name: 'assertion-A01', body: body.toString('base64'), ...extra },
    ] }] }],
  };
}

test('a malformed assertion attachment only affects its own case', context => {
  const output = runDirectory(fn => context.after(fn));
  writeJson(output, 'playwright.json', { suites: [{ specs: [
    recordedCase('OB-01', 'OB-AC-01', { body: Buffer.from('{').toString('base64') }),
    recordedCase('OB-02', 'OB-AC-02'),
  ] }] });
  const result = generateReport(output, plan, reviewed);
  assert.deepEqual(result.cases.map(item => item.status), ['ERROR', 'PASS']);
  assert.match(result.cases[0].reason ?? '', /assertion/);
});

test('an interrupted raw report still produces a result without claiming a pass', context => {
  const output = runDirectory(fn => context.after(fn));
  writeFileSync(join(output, 'playwright.json'), '{');
  const result = generateReport(output, plan, reviewed, 'Runner timed out');
  assert.equal(result.counts.PASS, 0);
  assert.equal(result.counts.NOT_RUN, 2);
  assert.match(result.reason ?? '', /playwright\.json/);
});
