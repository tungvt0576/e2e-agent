import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  createReadStream, existsSync, mkdirSync, readFileSync, readdirSync,
  realpathSync, renameSync, statSync, writeFileSync,
} from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stringify } from 'yaml';
import { z } from 'zod';
import { buildAgentPrompt, generatePlan, intakeSchema, library, runnerPlan, type Intake } from './planner.ts';
import { readPlan, type PlanCase } from '../plan.ts';
import { limits } from '../policy.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const runs = join(root, 'runs');
const jobsRoot = join(runs, 'web-jobs');
const assets = join(root, 'web');
const allowedStatic = new Map([['/', 'index.html'], ['/styles.css', 'styles.css'], ['/app.js', 'app.js']]);
const jobId = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/;
const runId = /^RUN-[\dT-]+Z-[\da-f]{8}$/;
const requestBodyLimit = 256_000;
const requestSchema = z.strictObject({
  input: intakeSchema,
  selectedIds: z.array(z.string().regex(/^OB-\d{2}$/)).min(1).max(limits.cases),
});

type GeneratedCase = ReturnType<typeof generatePlan>['cases'][number];
type Report = {
  runId: string;
  counts: Record<string, number>;
  buildId: string;
  reason?: string;
  cases: { caseId: string; status: string; evidenceRefs: string[] }[];
};

type Job = {
  id: string;
  createdAt: string;
  state: 'running' | 'completed' | 'error';
  runId?: string;
  exitCode?: number;
  message?: string;
  replayOf?: string;
  input: Intake;
  selected: string[];
  cases: GeneratedCase[];
};

class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function jobFile(id: string) {
  return join(jobsRoot, id, 'job.json');
}

function save(job: Job) {
  const file = jobFile(job.id);
  writeFileSync(file + '.tmp', JSON.stringify(job), { mode: 0o600 });
  renameSync(file + '.tmp', file);
}

function loadJob(id: string): Job {
  if (!jobId.test(id) || !existsSync(jobFile(id))) throw new HttpError(404, 'Không tìm thấy lượt chạy.');
  return JSON.parse(readFileSync(jobFile(id), 'utf8')) as Job;
}

function reportFor(job: Job): Report | undefined {
  if (!job.runId || !runId.test(job.runId)) return;
  const path = join(runs, job.runId, 'result.json');
  if (existsSync(path)) return JSON.parse(readFileSync(path, 'utf8')) as Report;
}

function summarize(job: Job) {
  const report = reportFor(job);
  return { id: job.id, createdAt: job.createdAt, state: job.state, runId: job.runId,
    ticket: job.input.ticket.split(/\r?\n/)[0].slice(0, 100), feature: job.input.feature ?? 'order-book',
    environment: job.input.environment, selectedCount: job.selected.length, counts: report?.counts,
    exitCode: job.exitCode };
}

function selectCases(entries: PlanCase[], selected: string[]) {
  const selection = new Set(selected);
  const cases = entries.filter(entry => selection.has(entry.id));
  if (selection.size !== selected.length || cases.length !== selected.length) {
    throw new HttpError(400, 'Chọn các case đã có automation trong plan hiện tại.');
  }
  return cases;
}

const formats: Record<string, string> = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.json': 'application/json', '.md': 'text/plain', '.yaml': 'text/plain',
  '.png': 'image/png', '.zip': 'application/zip',
};

function headers(res: ServerResponse) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
}

function sendJson(res: ServerResponse, data: unknown, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function streamFile(res: ServerResponse, file: string) {
  const extension = extname(file);
  const type = formats[extension];
  if (!type || !existsSync(file) || !statSync(file).isFile()) throw new HttpError(404, 'Không tìm thấy tệp.');
  res.writeHead(200, { 'Content-Type': type + (extension === '.png' || extension === '.zip' ? '' : '; charset=utf-8') });
  const stream = createReadStream(file);
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

function artifact(job: Job, name: string) {
  const report = reportFor(job);
  if (!report || !job.runId) throw new HttpError(404, 'Báo cáo chưa sẵn sàng.');
  const standard = ['result.json', 'report.md', 'test-plan.yaml', 'metadata.json'];
  const permitted = standard.includes(name) || report.cases.some(item =>
    item.evidenceRefs.includes(name) || (item.status === 'FAIL' && name === 'bugs/' + item.caseId + '.md'));
  if (!permitted || name.split('/').some(part => !/^[\w .-]+$/.test(part) || ['.', '..'].includes(part))) {
    throw new HttpError(404, 'Không tìm thấy bằng chứng.');
  }
  const directory = realpathSync(join(runs, job.runId));
  const path = join(directory, name);
  if (!existsSync(path)) throw new HttpError(404, 'Không tìm thấy bằng chứng.');
  const real = realpathSync(path);
  const offset = relative(directory, real);
  if (!offset || isAbsolute(offset) || offset === '..' || offset.startsWith('..' + sep)) {
    throw new HttpError(404, 'Không tìm thấy bằng chứng.');
  }
  return real;
}

async function jsonBody(req: IncomingMessage) {
  const length = Number(req.headers['content-length'] ?? 0);
  if (length > requestBodyLimit) throw new HttpError(413, 'Nội dung vượt quá giới hạn.');
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new HttpError(415, 'Yêu cầu cần nội dung JSON.');
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    const bytes = Buffer.from(chunk);
    total += bytes.length;
    if (total > requestBodyLimit) {
      req.resume();
      throw new HttpError(413, 'Nội dung vượt quá giới hạn.');
    }
    chunks.push(bytes);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    throw new HttpError(400, 'Nội dung JSON không hợp lệ.');
  }
}

export async function startWeb(port = 4300) {
  mkdirSync(jobsRoot, { recursive: true });
  let activeId: string | undefined;

  function history() {
    return readdirSync(jobsRoot).filter(id => jobId.test(id) && existsSync(jobFile(id)))
      .map(id => loadJob(id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  function view(job: Job) {
    const report = reportFor(job);
    if (job.state === 'running' && job.id !== activeId) {
      job.state = report ? 'completed' : 'error';
      if (!report) job.message = 'Phiên web dừng trước khi runner ghi báo cáo.';
    }
    return { ...job, report };
  }

  function startRun(input: Intake, selected: string[],
    previous?: { id: string; cases: GeneratedCase[]; entries: PlanCase[] }) {
    if (activeId) throw new HttpError(409, 'Đang có một lượt chạy. Hãy mở Lịch sử để theo dõi.');
    const { cases, entries } = previous ?? generatePlan(input);
    const filtered = selectCases(entries, selected);
    const id = randomUUID();
    const job: Job = { id, createdAt: new Date().toISOString(), state: 'running', input, selected, cases,
      replayOf: previous?.id };
    const directory = join(jobsRoot, id);
    mkdirSync(directory, { mode: 0o700 });
    const planFile = join(directory, 'plan.yaml');
    writeFileSync(planFile, stringify(runnerPlan(input, filtered, id)));
    save(job);
    activeId = id;
    const persistProgress = () => {
      try {
        save(job);
      } catch (error) {
        console.error('Không lưu được trạng thái lượt chạy', job.id, error);
      }
    };

    const child = spawn(process.execPath, ['src/cli.ts', 'run', planFile], {
      cwd: root, windowsHide: true, timeout: (limits.runSeconds + 60) * 1000,
      env: { ...process.env, E2E_PORT: '0', E2E_MOCK_FAULT: 'none', E2E_WEB_EVIDENCE: '1', FORCE_COLOR: '0' },
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    let pending = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (data: string) => {
      if (job.runId) return;
      pending = (pending + data).slice(-8000);
      const path = /^RUN_DIR=(.+)\r?\n/m.exec(pending)?.[1].trim();
      if (!path) return;
      const name = path.split(/[\\/]/).at(-1);
      if (name && runId.test(name)) {
        job.runId = name;
        persistProgress();
      }
    });
    child.on('error', () => { job.message = 'Không thể khởi động Playwright runner.'; });
    child.on('close', code => {
      job.exitCode = code ?? 1;
      try {
        job.state = reportFor(job) ? 'completed' : 'error';
      } catch (error) {
        job.state = 'error';
        console.error('Không đọc được báo cáo', job.id, error);
      }
      if (job.state === 'error') job.message ??= 'Runner dừng trước khi tạo báo cáo.';
      try {
        persistProgress();
      } finally {
        activeId = undefined;
      }
    });
    return summarize(job);
  }

  const server = createServer(async (req, res) => {
    headers(res);
    const address = server.address();
    const localPort = typeof address === 'object' && address ? address.port : port;
    const allowedHosts = new Set(['127.0.0.1:' + localPort, 'localhost:' + localPort]);
    const host = req.headers.host ?? '';
    try {
      if (!allowedHosts.has(host)) throw new HttpError(403, 'Dashboard chỉ chạy trên localhost.');
      if (req.headers.origin && req.headers.origin !== 'http://' + host) {
        throw new HttpError(403, 'Yêu cầu ngoài phiên dashboard.');
      }
      const url = new URL(req.url ?? '/', 'http://' + host);
      const path = url.pathname;
      if (req.method === 'GET') {
        const asset = allowedStatic.get(path);
        if (asset) return streamFile(res, join(assets, asset));
        if (path === '/api/library') return sendJson(res, { cases: library() });
        if (path === '/api/runs') return sendJson(res, {
          runs: history().slice(0, 100).map(job => summarize(view(job))),
          libraryCount: library().length,
        });
        const detail = /^\/api\/runs\/([^/]+)(\/artifact)?$/.exec(path);
        if (detail) {
          const job = view(loadJob(detail[1]));
          if (detail[2]) return streamFile(res, artifact(job, url.searchParams.get('file') ?? ''));
          return sendJson(res, job);
        }
      }
      if (req.method === 'POST' && path === '/api/plans') {
        const input = intakeSchema.parse(await jsonBody(req));
        const { cases, needsSource } = generatePlan(input);
        return sendJson(res, { cases, needsSource });
      }
      if (req.method === 'POST' && path === '/api/plans/export') {
        const { input, selectedIds } = requestSchema.parse(await jsonBody(req));
        const cases = selectCases(generatePlan(input).entries, selectedIds);
        return sendJson(res, { yaml: stringify(runnerPlan(input, cases, randomUUID())) });
      }
      if (req.method === 'POST' && path === '/api/agent-prompt') {
        const input = intakeSchema.parse(await jsonBody(req));
        return sendJson(res, { prompt: buildAgentPrompt(input) });
      }
      if (req.method === 'POST' && path === '/api/runs') {
        const request = requestSchema.parse(await jsonBody(req));
        return sendJson(res, startRun(request.input, request.selectedIds), 202);
      }
      const replay = /^\/api\/runs\/([^/]+)\/replay$/.exec(path);
      if (req.method === 'POST' && replay) {
        const original = view(loadJob(replay[1]));
        if (original.state === 'running') throw new HttpError(409, 'Lượt chạy gốc chưa kết thúc.');
        const { plan } = readPlan(join(jobsRoot, original.id, 'plan.yaml'));
        return sendJson(res, startRun(original.input, original.selected, {
          id: original.id, cases: original.cases, entries: plan.cases,
        }), 202);
      }
      throw new HttpError(404, 'Không tìm thấy trang.');
    } catch (error) {
      if (res.headersSent) return res.destroy();
      if (error instanceof HttpError) return sendJson(res, { error: error.message }, error.status);
      if (error instanceof z.ZodError) {
        const issue = error.issues[0];
        const message = issue.code === 'custom' ? issue.message : 'Kiểm tra lại nội dung và độ dài các trường.';
        return sendJson(res, { error: message }, 400);
      }
      console.error(error);
      sendJson(res, { error: 'Dashboard chưa thể xử lý yêu cầu này.' }, 500);
    }
  });
  await new Promise<void>((ready, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => { server.off('error', reject); ready(); });
  });
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = await startWeb(Number(process.env.E2E_WEB_PORT ?? 4300));
  const address = server.address();
  if (typeof address === 'object' && address) console.log('Verify E2E · http://127.0.0.1:' + address.port);
}
