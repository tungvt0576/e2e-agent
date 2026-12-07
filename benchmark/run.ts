import { spawnSync } from 'node:child_process';
import { readFileSync, mkdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { writeJson } from '../src/report.ts';

const benchmark = [
  { name: 'baseline-1', fault: 'none', checks: { 'OB-01': 'PASS' } },
  { name: 'baseline-2', fault: 'none', checks: { 'OB-01': 'PASS' } },
  { name: 'baseline-3', fault: 'none', checks: { 'OB-01': 'PASS' } },
  { name: 'wrong-filter', fault: 'filter', checks: { 'OB-02': 'FAIL', 'OB-08': 'FAIL' } },
  { name: 'business-error-http-200', fault: 'business-code', checks: { 'OB-07': 'FAIL' } },
  { name: 'ui-api-mismatch', fault: 'ui-mismatch', checks: { 'OB-12': 'FAIL' } },
  { name: 'same-wrong-value', fault: 'shared-quantity', checks: { 'OB-12': 'FAIL' } },
  { name: 'locator-change', fault: 'locator', checks: { 'OB-02': 'ERROR' } },
  { name: 'empty-fixture', fault: 'fixture-empty', checks: { 'OB-01': 'BLOCKED' } },
];

const directory = join('runs', 'BENCHMARK-' + new Date().toISOString().replace(/[:.]/g, '-'));
mkdirSync(directory, { recursive: true });
writeJson(directory, 'expected.json', benchmark);

const results = [];
for (const scenario of benchmark) {
  const response = spawnSync(process.execPath, ['src/cli.ts', 'run'], {
    env: { ...process.env, E2E_MOCK_FAULT: scenario.fault }, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024,
  });
  const run = response.stdout?.match(/^RUN_DIR=(.+)$/m)?.[1].trim();
  if (!run) throw new Error(scenario.name + ' · ' + (response.stderr || response.error));
  const outcome = JSON.parse(readFileSync(join(run, 'result.json'), 'utf8')) as {
    cases: { caseId: string; status: string; evidenceRefs: string[] }[];
  };
  const cases = new Map(outcome.cases.map(entry => [entry.caseId, entry.status]));
  const checks = Object.entries(scenario.checks).map(([id, expected]) => ({ id, expected, actual: cases.get(id) }));
  const measured = {
    name: scenario.name, run: relative(directory, run), checks,
    pass: checks.every(check => check.expected === check.actual) &&
      (scenario.fault !== 'none' || Array.from(cases.values()).every(status => status === 'PASS')),
    falsePasses: checks.filter(check => check.expected !== 'PASS' && check.actual === 'PASS').length,
    failuresWithoutEvidence: outcome.cases.filter(entry => entry.status === 'FAIL' && !entry.evidenceRefs.length).length,
    passingCases: Array.from(cases).filter(([, status]) => status === 'PASS').map(([id]) => id),
  };
  console.log(scenario.name + ' · ' + (measured.pass ? 'PASS' : 'FAIL'));
  results.push(measured);
}

const baseline = results.filter(item => item.name.startsWith('baseline-'));
const stable = baseline[0].passingCases.filter(id => baseline.every(item => item.passingCases.includes(id)));
const summary = {
  scenarios: results,
  stability: stable.length / 13,
  falsePasses: results.reduce((sum, item) => sum + item.falsePasses, 0),
  failuresWithoutEvidence: results.reduce((sum, item) => sum + item.failuresWithoutEvidence, 0),
};
writeJson(directory, 'result.json', summary);
console.log('BENCHMARK_DIR=' + directory);
process.exitCode = results.every(item => item.pass) && summary.stability >= 0.8 && !summary.failuresWithoutEvidence ? 0 : 1;
