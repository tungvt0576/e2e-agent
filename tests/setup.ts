import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { mockOrigin, sessionCookie } from '../src/policy.ts';

export default async function setup() {
  const origin = mockOrigin(Number(process.env.E2E_PORT ?? 4175));
  const output = process.env.E2E_RUN_DIR;
  const preflight: { buildId: string; ready: boolean; reason?: string } = { buildId: 'UNKNOWN', ready: false };
  try {
    const options = { redirect: 'error', signal: AbortSignal.timeout(3000) } as const;
    const health = await fetch(origin + '/health', options);
    if (!health.ok) throw new Error('Mock health check failed');
    const result = await health.json() as { buildId?: string; fixtureReady?: boolean };
    if (result.buildId !== 'order-book-v1') throw new Error('Unexpected mock build');
    preflight.buildId = result.buildId;
    if (result.fixtureReady !== true) throw new Error('Synthetic fixture is unavailable');
    const session = await fetch(origin + '/order-book', {
      ...options, headers: { cookie: sessionCookie.name + '=' + sessionCookie.value },
    });
    if (!session.ok) throw new Error('Synthetic session is unavailable');
    preflight.ready = true;
  } catch (error) {
    preflight.reason = error instanceof Error ? error.message : 'Mock preflight failed';
  }
  if (output) writeFileSync(join(output, 'preflight.json'), JSON.stringify(preflight, null, 2) + '\n');
  if (!preflight.ready) throw new Error('BLOCKED: ' + preflight.reason);
}
