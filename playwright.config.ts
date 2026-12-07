import { defineConfig } from '@playwright/test';
import { join } from 'node:path';
import { limits, mockOrigin } from './src/policy.ts';

const origin = mockOrigin(Number(process.env.E2E_PORT ?? 4175));
const output = process.env.E2E_RUN_DIR ?? 'test-results';
const channel = process.env.E2E_BROWSER_CHANNEL;
if (channel && !['chromium', 'chrome', 'msedge'].includes(channel)) throw new Error('Unknown browser channel');

export default defineConfig({
  testDir: './tests',
  testMatch: ['**/*.spec.ts'],
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: limits.caseSeconds * 1000,
  globalTimeout: limits.runSeconds * 1000,
  globalSetup: './tests/setup.ts',
  expect: { timeout: 3500 },
  reporter: [
    ['list'],
    ['html', { outputFolder: join(output, 'html'), open: 'never' }],
    ['json', { outputFile: join(output, 'playwright.json') }],
  ],
  outputDir: join(output, 'evidence'),
  use: {
    baseURL: origin,
    browserName: 'chromium',
    channel,
    serviceWorkers: 'block',
    screenshot: process.env.E2E_WEB_EVIDENCE === '1' ? 'on' : 'only-on-failure',
    trace: 'retain-on-failure',
    actionTimeout: 5000,
    navigationTimeout: 5000,
  },
});
