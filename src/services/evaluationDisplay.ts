import type { ProblemTrace, VersionRecord } from '../types/promo';

export function evaluationLabel(record: VersionRecord): string {
  if (record.strict_opt) return '严格通过';
  if (!record.legal_ok) return '未通过合法性校验';
  if (record.delta_cents === 0) return '方案最优，未通过严格校验';
  if (record.delta_cents != null && record.delta_cents > 0) return '合法但次优';
  return '未通过严格校验';
}

export function submittedQuoteCents(trace: ProblemTrace | null | undefined): number | null {
  const answer = trace?.steps.slice().reverse().find((step) => step.answer)?.answer;
  if (!answer) return null;
  try {
    const quote = JSON.parse(answer)?.claimed_total;
    if (typeof quote === 'number' && Number.isFinite(quote)) return Math.round(quote * 100);
  } catch {
    // Older trace previews may contain truncated JSON.
  }
  return null;
}
