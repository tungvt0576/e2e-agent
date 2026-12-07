import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { parse } from 'yaml';
import { z } from 'zod';
import { browserTargets, limits, mockAccount } from './policy.ts';

const field = z.string().regex(/^[a-z][a-z0-9_]*$/);
const dataRef = z.string().regex(/^test_data\.(symbol|status|page)$/);
const stepId = z.string().regex(/^S\d+$/);
const requirement = z.enum(['OB-AC-01', 'OB-AC-02', 'OB-AC-03', 'OB-AC-04', 'OB-API-01', 'OB-API-02']);
const step = z.discriminatedUnion('action', [
  z.strictObject({ id: stepId, action: z.literal('browser.navigate'), target: z.literal(browserTargets[0]) }),
  z.strictObject({ id: stepId, action: z.literal('browser.fill'), target: z.literal(browserTargets[1]), value_ref: dataRef }),
  z.strictObject({ id: stepId, action: z.literal('browser.select'), target: z.literal(browserTargets[2]), value_ref: dataRef }),
  z.strictObject({ id: stepId, action: z.literal('browser.click'), target: z.enum(['search-button', 'clear-button', 'next-page']) }),
  z.strictObject({ id: stepId, action: z.literal('browser.read_table'), target: z.literal('orders-table'), save_as: field }),
  z.strictObject({
    id: stepId, action: z.literal('api.request'), operation_id: z.literal('searchOrders'), save_as: field,
    params: z.strictObject({ symbol_ref: dataRef.optional(), page_ref: dataRef.optional(), status_ref: dataRef.optional() }),
  }),
]);

const caseSchema = z.strictObject({
  id: z.string().regex(/^OB-\d{2}$/),
  title: z.string().trim().min(1).max(160),
  type: z.enum(['ui', 'api', 'cross-layer']),
  risk_level: z.literal('read-only'),
  requirement_refs: z.array(requirement).min(1),
  preconditions: z.array(z.string().trim().min(1)).min(1),
  test_data: z.strictObject({
    symbol: z.string().min(1).max(16).optional(),
    status: z.enum(['OPEN', 'FILLED']).optional(),
    page: z.number().int().positive().optional(),
  }),
  steps: z.array(step).min(1).max(limits.requestsPerCase),
  assertions: z.array(z.strictObject({
    id: z.string().regex(/^A\d+$/), actual: field, compare_with: field.optional(),
    expected: z.string().trim().min(1), source: requirement,
  })).min(1),
  evidence: z.strictObject({
    screenshot: z.literal('on_failure'), trace: z.literal('on_failure'), api_response: z.literal('redacted'),
  }),
  cleanup: z.strictObject({ required: z.literal(false) }),
});

const planSchema = z.strictObject({
  plan_id: z.string().regex(/^[A-Z0-9-]{1,80}$/),
  project: z.literal('brokerage-web'),
  environment: z.enum(['mock', 'sit']),
  feature: z.literal('order-book'),
  objective: z.string().trim().min(1).max(500),
  account_alias: z.literal(mockAccount),
  cases: z.array(caseSchema).min(1).max(limits.cases),
});

export type Plan = z.infer<typeof planSchema>;
export type PlanCase = Plan['cases'][number];

function requireUnique(values: string[], label: string) {
  if (new Set(values).size !== values.length) throw new Error('Duplicate ' + label);
}

export function validatePlan(input: unknown): Plan {
  const plan = planSchema.parse(input);
  requireUnique(plan.cases.map(entry => entry.id), 'case ID');
  for (const entry of plan.cases) {
    requireUnique(entry.steps.map(item => item.id), entry.id + ' step ID');
    requireUnique(entry.assertions.map(item => item.id), entry.id + ' assertion ID');
    const outputs = entry.steps.flatMap(item => 'save_as' in item ? [item.save_as] : []);
    requireUnique(outputs, entry.id + ' output');
    const usesApi = entry.steps.some(item => item.action === 'api.request');
    const usesBrowser = entry.steps.some(item => item.action !== 'api.request');
    const actualType = usesApi && usesBrowser ? 'cross-layer' : usesApi ? 'api' : 'ui';
    if (entry.type !== actualType) throw new Error(entry.id + ' steps do not match case type');
    for (const item of entry.steps) {
      const refs = 'params' in item ? Object.values(item.params) : 'value_ref' in item ? [item.value_ref] : [];
      for (const ref of refs) {
        if (ref && !Object.hasOwn(entry.test_data, ref.split('.')[1])) {
          throw new Error(entry.id + ' unresolved test data reference ' + ref);
        }
      }
    }
    for (const assertion of entry.assertions) {
      if (!entry.requirement_refs.includes(assertion.source)) throw new Error(entry.id + ' assertion source is outside scope');
      if (!outputs.includes(assertion.actual) || (assertion.compare_with && !outputs.includes(assertion.compare_with))) {
        throw new Error(entry.id + ' invalid assertion reference ' + assertion.id);
      }
    }
  }
  return plan;
}

export function readPlan(path: string) {
  const content = readFileSync(path, 'utf8');
  if (Buffer.byteLength(content) > 128_000) throw new Error('Plan exceeds 128 KB');
  return { content, plan: validatePlan(parse(content, { maxAliasCount: 0 })) };
}

export function reviewedCases(plan: Plan, baseline: Plan) {
  const reviewed = new Map(baseline.cases.map(entry => [entry.id, entry]));
  return plan.cases.filter(entry => isDeepStrictEqual(entry, reviewed.get(entry.id)));
}
