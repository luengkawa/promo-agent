import { describe, expect, it } from 'vitest';
import type { VersionRecord } from '../src/types/promo';
import { evaluationLabel, submittedQuoteCents } from '../src/services/evaluationDisplay';

const baseRecord = {
  strict_opt: false,
  legal_ok: true,
  delta_cents: 0,
} as VersionRecord;

describe('evaluation display', () => {
  it('distinguishes an optimal plan that fails strict evaluation from a more expensive plan', () => {
    expect(evaluationLabel(baseRecord)).toBe('方案最优，未通过严格校验');
    expect(evaluationLabel({ ...baseRecord, delta_cents: 2500 })).toBe('合法但次优');
    expect(evaluationLabel({ ...baseRecord, strict_opt: true })).toBe('严格通过');
    expect(evaluationLabel({ ...baseRecord, legal_ok: false })).toBe('未通过合法性校验');
  });

  it('reads the final submitted quote and tolerates incomplete historical previews', () => {
    expect(submittedQuoteCents({ steps: [
      { idx: 1, role: 'assistant', answer: '{"claimed_total":2124.70}' },
      { idx: 2, role: 'assistant', answer: '{"claimed_total":2099.70}' },
    ] })).toBe(209970);
    expect(submittedQuoteCents({ steps: [
      { idx: 1, role: 'assistant', answer: '{"claimed_total":' },
    ] })).toBeNull();
    expect(submittedQuoteCents(null)).toBeNull();
  });
});
