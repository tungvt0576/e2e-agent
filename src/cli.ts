import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readPlan, reviewedCases } from './plan.ts';
import { limits, mockOrigin } from './policy.ts';
import { generateReport, writeJson } from './report.ts';
import { startMock } from '../mock/server.ts';

const baselinePath = 'specs/order-book.yaml';
const sitReason = 'SIT chưa có cấu hình được cấp quyền, tài khoản thử và luồng xác thực.';
const [command, argument, extra] = process.argv.slice(2);

async function main() {
  if (extra || !['validate', 'preflight', 'run'].includes(command)) {
    throw new Error('Usage: node src/cli.ts validate [plan] | preflight [mock|sit] | run [plan]');
  }
  if (command === 'preflight') {
    const environment = argument ?? 'mock';
    if (environment === 'sit') {
      console.log('BLOCKED ' + sitReason);
      return 2;
    }
    if (environment !== 'mock') throw new Error('Unknown environment');
    console.log('READY_CONFIG ' + mockOrigin(Number(process.env.E2E_PORT ?? 4175)));
    console.log('Runner checks build, fixture and session before execution.');
    return 0;
  }

  const { content, plan } = readPlan(argument ?? baselinePath);
  const { plan: baseline } = readPlan(baselinePath);
  const approved = new Set(reviewedCases(plan, baseline).map(entry => entry.id));
  if (command === 'validate') {
    console.log('VALID ' + plan.plan_id + ' · ' + plan.cases.length + ' case · ' + approved.size + ' khớp regression');
    return 0;
  }

  const runId = 'RUN-' + new Date().toISOString().replace(/[:.]/g, '-') + '-' + randomUUID().slice(0, 8);
  const output = resolve('runs', runId);
  mkdirSync(output, { recursive: true });
  console.log('RUN_DIR=' + output);
  writeFileSync(join(output, 'test-plan.yaml'), content);
  const startedAt = new Date().toISOString();
  const start = Date.now();
  let problem: string | undefined;
  let runnerExitCode = 0;
  let blocked = plan.environment === 'sit';
  if (blocked) {
    problem = sitReason;
  } else if (approved.size) {
    const ids = '\\b(?:' + [...approved].join('|') + ') ';
    const mock = await startMock(Number(process.env.E2E_PORT ?? 0), process.env.E2E_MOCK_FAULT).catch(error => {
      blocked = true;
      problem = error instanceof Error ? error.message : 'Mock startup failed';
    });
    if (mock) {
      try {
        runnerExitCode = await new Promise<number>((done, reject) => {
          const runner = spawn(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', '--grep', ids], {
            stdio: 'inherit', env: { ...process.env, E2E_RUN_DIR: output, E2E_PORT: String(mock.port) },
            timeout: (limits.runSeconds + 30) * 1000,
          });
          runner.once('error', reject);
          runner.once('close', code => done(code ?? 1));
        });
        if (runnerExitCode) problem = 'Playwright exit code ' + runnerExitCode;
      } catch (error) {
        runnerExitCode = 1;
        problem = error instanceof Error ? error.message : 'Playwright startup failed';
      } finally {
        mock.server.close();
        mock.server.closeAllConnections();
      }
    }
  }
  const result = generateReport(output, plan, approved, problem, blocked);
  const revision = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' });
  writeJson(output, 'metadata.json', {
    runId, project: plan.project, feature: plan.feature, environment: plan.environment,
    accountAlias: plan.account_alias, buildId: result.buildId,
    planSha256: createHash('sha256').update(content).digest('hex'),
    policySha256: createHash('sha256').update(readFileSync(new URL('./policy.ts', import.meta.url))).digest('hex'),
    revision: revision.status === 0 ? revision.stdout.trim() : 'UNKNOWN',
    policy: plan.environment === 'sit' ? 'sit-blocked' : 'local-read-only',
    fault: process.env.E2E_MOCK_FAULT ?? 'none',
    startedAt, endedAt: new Date().toISOString(), durationMs: Date.now() - start, runnerExitCode,
  });
  console.log(JSON.stringify(result.counts));
  if (result.counts.FAIL || result.counts.ERROR) return 1;
  if (runnerExitCode) return result.counts.BLOCKED ? 2 : 1;
  return result.counts.PASS === plan.cases.length ? 0 : 2;
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
