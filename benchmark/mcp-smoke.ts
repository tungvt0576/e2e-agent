import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';
import { startMock } from '../mock/server.ts';
import { mockOrigin } from '../src/policy.ts';

const mock = await startMock(0);
const origin = mockOrigin(mock.port);
const channel = process.env.E2E_BROWSER_CHANNEL ?? 'msedge';
if (!['msedge', 'chrome'].includes(channel)) {
  mock.server.close();
  throw new Error('MCP smoke requires an installed Edge or Chrome channel');
}
const mcp = spawn(process.execPath, [
  'node_modules/@playwright/mcp/cli.js',
  '--headless', '--isolated', '--block-service-workers', '--browser', channel,
  '--allowed-origins', origin, '--storage-state', resolve('config/mock-storage-state.json'),
], { stdio: ['pipe', 'pipe', 'inherit'] });
const lines = createInterface({ input: mcp.stdout })[Symbol.asyncIterator]();
let requestId = 0;

async function send(method: string, params?: unknown, notification = false) {
  const id = notification ? undefined : ++requestId;
  mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  if (notification) return;
  while (true) {
    const line = await lines.next();
    if (line.done) break;
    const reply = JSON.parse(line.value);
    if (reply.id !== id) continue;
    if (reply.error || reply.result?.isError) throw new Error(JSON.stringify(reply.error ?? reply.result));
    return reply.result;
  }
  throw new Error('MCP ended before replying to ' + method);
}

const timer = setTimeout(() => mcp.kill(), 30_000);
try {
  await send('initialize', { protocolVersion: '2025-03-26', capabilities: {},
    clientInfo: { name: 'order-book-mcp-smoke', version: '0.1.0' } });
  await send('notifications/initialized', {}, true);
  await send('tools/call', { name: 'browser_navigate', arguments: { url: origin + '/order-book' } });
  const reply = await send('tools/call', { name: 'browser_snapshot', arguments: {} });
  const text = JSON.stringify(reply);
  assert.match(text, /Mã chứng khoán/);
  assert.match(text, /Danh sách lệnh/);
  console.log('MCP snapshot · PASS');
} finally {
  clearTimeout(timer);
  mcp.stdin.end();
  mcp.kill();
  mock.server.close();
  mock.server.closeAllConnections();
}
