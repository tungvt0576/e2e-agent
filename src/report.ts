import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { z } from 'zod';
import type { Plan, PlanCase } from './plan.ts';

const verdicts = ['PASS', 'FAIL', 'BLOCKED', 'NEEDS_REVIEW', 'NOT_RUN', 'ERROR'] as const;
type Verdict = typeof verdicts[number];

const assertionSchema = z.object({
  id: z.string(), source: z.string(), actual: z.unknown(), expected: z.unknown(),
  status: z.enum(['PASS', 'FAIL']),
});
const caseResult = z.object({
  caseId: z.string(),
  title: z.string(),
  status: z.enum(verdicts),
  attempt: z.number().int().nonnegative(),
  durationMs: z.number().nonnegative(),
  assertions: z.array(assertionSchema),
  classification: z.enum(['test_script', 'environment', 'requirement', 'unknown']).nullable(),
  rootCauseStatus: z.literal('unconfirmed'),
  cleanupStatus: z.literal('not_required'),
  evidenceRefs: z.array(z.string()),
  reason: z.string().optional(),
});

type CaseResult = z.infer<typeof caseResult>;
type Attachment = { name: string; body?: string; path?: string };
type Attempt = {
  status: string;
  duration: number;
  attachments?: Attachment[];
  errors?: { message?: string }[];
};
type Suite = {
  suites?: Suite[];
  specs?: { title: string; tests: { results: Attempt[] }[] }[];
};
type PlaywrightResult = { errors?: { message?: string }[]; suites?: Suite[] };
type Preflight = { buildId: string; ready: boolean; reason?: string };

export function writeJson(dir: string, name: string, data: unknown) {
  const path = join(dir, name);
  const pending = path + '.tmp';
  writeFileSync(pending, JSON.stringify(data, null, 2) + '\n');
  renameSync(pending, path);
}

function parseJson<T>(content: string): T | undefined {
  try {
    return JSON.parse(content) ?? undefined;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
}

function readJson<T>(file: string): T | undefined {
  if (existsSync(file)) return parseJson<T>(readFileSync(file, 'utf8'));
}

function* collect(suites: Suite[]): Generator<[string, Attempt[]]> {
  for (const suite of suites) {
    for (const spec of suite.specs ?? []) {
      yield [spec.title.split(' ')[0], spec.tests.flatMap(result => result.results)];
    }
    yield* collect(suite.suites ?? []);
  }
}

function attachmentJson(file: Attachment) {
  if (file.body) return parseJson(Buffer.from(file.body, 'base64').toString('utf8'));
  if (file.path) return readJson(file.path);
}

function normalizeCase(entry: PlanCase, recorded: Attempt[], output: string,
  runProblem: string | undefined, isBlocked: boolean, isReviewed: boolean): CaseResult {
  const base = {
    caseId: entry.id, title: entry.title, attempt: recorded.length,
    durationMs: recorded.reduce((sum, attempt) => sum + Math.max(0, attempt.duration), 0),
    assertions: [], evidenceRefs: [], classification: null,
    rootCauseStatus: 'unconfirmed', cleanupStatus: 'not_required',
  } as const;
  const attempt = recorded[0];
  if (!attempt || ['skipped', 'interrupted'].includes(attempt.status)) {
    const status = isBlocked ? 'BLOCKED' : !isReviewed ? 'NEEDS_REVIEW' : 'NOT_RUN';
    return caseResult.parse({ ...base, status,
      classification: status === 'BLOCKED' ? 'environment' : status === 'NEEDS_REVIEW' ? 'requirement' : null,
      reason: status === 'NEEDS_REVIEW' ? 'Case khác bản regression đã review.' : runProblem,
    });
  }

  const assertions: z.infer<typeof assertionSchema>[] = [];
  const evidenceRefs = new Set<string>();
  let invalidAssertion = false;
  for (const file of attempt.attachments ?? []) {
    if (file.name.startsWith('assertion-')) {
      const assertion = assertionSchema.safeParse(attachmentJson(file));
      if (assertion.success && assertion.data.actual !== undefined && assertion.data.expected !== undefined) {
        assertions.push(assertion.data);
      } else {
        invalidAssertion = true;
      }
    }
    if (file.path && existsSync(file.path)) evidenceRefs.add(relative(output, file.path).replaceAll('\\', '/'));
    if (file.name === 'api-response-redacted') {
      const content = attachmentJson(file);
      if (content === undefined) continue;
      const dir = join(output, 'api-responses');
      mkdirSync(dir, { recursive: true });
      writeJson(dir, entry.id + '.json', content);
      evidenceRefs.add('api-responses/' + entry.id + '.json');
    }
  }
  if (assertions.length) evidenceRefs.add('result.json');
  const allPassed = entry.assertions.every(expected =>
    assertions.some(actual => actual.id === expected.id && actual.source === expected.source && actual.status === 'PASS'));
  const attemptReason = attempt.errors?.[0]?.message?.split('\n')[0];
  const status = recorded.length !== 1 ? 'ERROR'
    : assertions.some(result => result.status === 'FAIL') ? 'FAIL'
    : invalidAssertion ? 'ERROR'
    : !assertions.length && /browserType\.launch:/i.test(attemptReason ?? '') ? 'BLOCKED'
    : attempt.status === 'passed' && allPassed ? 'PASS' : 'ERROR';
  return caseResult.parse({ ...base, status, assertions, evidenceRefs: [...evidenceRefs],
    classification: status === 'ERROR' ? 'test_script'
      : status === 'FAIL' ? 'unknown' : status === 'BLOCKED' ? 'environment' : null,
    reason: status === 'ERROR'
      ? attemptReason ?? (invalidAssertion ? 'Bản ghi assertion bị hỏng.' : 'Runner chưa ghi đủ kết quả assertion.')
      : status === 'BLOCKED' ? attemptReason
      : status === 'FAIL' && !evidenceRefs.size ? 'Runner thiếu evidence.' : undefined,
  });
}

function code(value: unknown) {
  return '\n\x60\x60\x60json\n' + JSON.stringify(value, null, 2) + '\n\x60\x60\x60\n';
}

export function generateReport(output: string, plan: Plan, reviewed: Set<string>, runProblem?: string, blocked = false) {
  const rawFile = join(output, 'playwright.json');
  const raw = readJson<PlaywrightResult>(rawFile);
  const preflight = readJson<Preflight>(join(output, 'preflight.json'));
  const attempts = new Map(collect(raw?.suites ?? []));
  const invalidReport = !raw && existsSync(rawFile) ? 'Runner ghi playwright.json chưa hoàn chỉnh.' : undefined;
  const reason = preflight?.reason ?? raw?.errors?.[0]?.message?.split('\n')[0] ??
    ([invalidReport, runProblem].filter(Boolean).join(' ') || undefined);
  const environmentBlocked = blocked || preflight?.ready === false ||
    /executable doesn't exist|failed to launch|already used|permission denied|EPERM|EACCES/i.test(reason ?? '');
  const cases = plan.cases.map(entry =>
    normalizeCase(entry, attempts.get(entry.id) ?? [], output, reason, environmentBlocked, reviewed.has(entry.id)));
  const counts = Object.fromEntries(verdicts.map(verdict => [verdict, cases.filter(entry => entry.status === verdict).length]));
  const result = { runId: output.split(/[\\/]/).at(-1), environment: plan.environment,
    buildId: preflight?.buildId ?? 'UNKNOWN', objective: plan.objective, counts, cases, reason };
  writeJson(output, 'cleanup-result.json', { status: 'not_required', reason: 'read-only' });

  const report = ['# Kết quả kiểm thử Order Book', '',
    'Run **' + result.runId + '** · môi trường **' + plan.environment + '** · build **' + result.buildId + '**', '',
    ...Object.entries(counts).map(([verdict, total]) => '- ' + verdict + ' · ' + total), '',
    'Cleanup · không cần cho các case chỉ đọc.', '',
    '| Case | Kịch bản | Kết quả | Evidence |', '| --- | --- | --- | --- |',
  ];
  for (const entry of cases) {
    const evidence = entry.evidenceRefs.map(ref => '[' + ref + '](' + ref + ')').join(', ');
    report.push('| ' + entry.caseId + ' | ' + entry.title.replace(/[|\r\n]/g, ' ') + ' | ' + entry.status +
      ' | ' + (evidence || entry.reason?.replace(/[|\r\n]/g, ' ') || '—') + ' |');
    if (entry.status !== 'FAIL') continue;
    const bugDir = join(output, 'bugs');
    mkdirSync(bugDir, { recursive: true });
    const baseline = plan.cases.find(item => item.id === entry.caseId)!;
    const bug = ['# ' + entry.caseId + ' · ' + entry.title, '',
      'Build **' + result.buildId + '** · lần chạy ' + entry.attempt + ' · nguyên nhân chưa được xác nhận', '',
      '## Tái hiện', '', ...baseline.preconditions.map(item => '- ' + item), '',
      ...baseline.steps.map(item => '1. ' + item.id + ' · ' + item.action + ' · ' + JSON.stringify(item)), '',
      '## Assertion thất bại', ''];
    for (const assertion of entry.assertions.filter(item => item.status === 'FAIL')) {
      bug.push('Nguồn **' + assertion.source + '**', '', '**Kỳ vọng**', code(assertion.expected),
        '**Quan sát**', code(assertion.actual));
    }
    bug.push('## Bằng chứng', '', ...entry.evidenceRefs.map(ref => '- [' + ref + '](../' + ref + ')'));
    writeFileSync(join(bugDir, entry.caseId + '.md'), bug.join('\n') + '\n');
  }
  if (counts.FAIL) report.push('', 'Chi tiết tái hiện nằm trong thư mục [bugs](bugs).');
  if (existsSync(join(output, 'html', 'index.html'))) report.push('', '[Báo cáo Playwright HTML](html/index.html)');
  writeFileSync(join(output, 'report.md'), report.join('\n') + '\n');
  writeJson(output, 'result.json', result);
  return result;
}
