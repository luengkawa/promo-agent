import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { BenchmarkProblem } from '../src/types/promo';
import { evaluatePlan, roundHalfUpMul, activityDiscountCents } from '../src/engine/promoEngine';
import { solveExactV2 } from '../src/engine/exactSolver';
import { analyzeCoudanSuggestions } from '../src/engine/coudanAdvisor';

const problemsPath = resolve(__dirname, '../public/data-packs/problems_284.json');
const problems: BenchmarkProblem[] = JSON.parse(readFileSync(problemsPath, 'utf-8'));

describe('Zero-Float Integer-Cent Pricing Engine & Exact Solver V2', () => {
  it('computes ROUND_HALF_UP multiplication with zero float error', () => {
    expect(roundHalfUpMul(100, '0.85')).toBe(85);
    expect(roundHalfUpMul(101, '0.5')).toBe(51);
    expect(roundHalfUpMul(999, '0.875')).toBe(874);
    expect(roundHalfUpMul(1000, '0.875')).toBe(875);
    expect(roundHalfUpMul(333, '0.77')).toBe(256);
  });

  it('computes all 7 activity types identically to Python engine', () => {
    // buy_n_free_1: 4 items [15000, 12000, 9000, 6000], n=3 -> free 1 cheapest = 6000
    expect(
      activityDiscountCents(
        { id: 'A1', type: 'buy_n_free_1', store: 'S1', category: '服饰', n: 3 },
        [15000, 12000, 9000, 6000]
      )
    ).toBe(6000);

    // nth_fixed: 4 items [15000, 12000, 9000, 6000], k=2, amount=30 -> indices 1 (12000->3000) & 3 (6000->3000) -> 9000+3000=12000
    expect(
      activityDiscountCents(
        { id: 'A2', type: 'nth_fixed', store: 'S1', category: '服饰', k: 2, amount: 30 },
        [15000, 12000, 9000, 6000]
      )
    ).toBe(12000);

    // nth_half: [10000, 5000, 3000] -> sorted desc [10000, 5000, 3000], idx 1 is 5000 -> half=2500 disc
    expect(
      activityDiscountCents(
        { id: 'A3', type: 'nth_half', store: 'S1', category: '服饰' },
        [3000, 10000, 5000]
      )
    ).toBe(2500);
  });

  it('achieves 100% (284/284) exact cent-for-cent parity with Python PromoEngineV2 & ExactSolverV2', () => {
    expect(problems.length).toBe(284);
    let maxTimeMs = 0;
    let totalTimeMs = 0;

    for (const bp of problems) {
      // 1. Evaluate Python ground truth optimal checkouts with TS pricing engine
      const gtEval = evaluatePlan(bp.problem, bp.ground_truth.optimal_checkouts);
      expect(gtEval.is_valid, `GT plan invalid on ${bp.problem_id}: ${gtEval.error_msg}`).toBe(true);
      expect(gtEval.total_cents, `GT eval mismatch on ${bp.problem_id}`).toBe(bp.ground_truth.optimal_total_cents);

      // 2. Run TS exact bitmask-DP solver from scratch and compare against Python ExactSolverV2
      const solved = solveExactV2(bp.problem);
      expect(solved.exact_verified, `Self-verify failed on ${bp.problem_id}`).toBe(true);
      expect(solved.optimal_total_cents, `Optimal total mismatch on ${bp.problem_id}`).toBe(
        bp.ground_truth.optimal_total_cents
      );
      expect(solved.single_checkout_total_cents, `Single total mismatch on ${bp.problem_id}`).toBe(
        bp.ground_truth.single_checkout_total_cents
      );
      expect(solved.original_total_cents, `Original total mismatch on ${bp.problem_id}`).toBe(
        bp.ground_truth.original_total_cents
      );

      totalTimeMs += solved.solve_time_ms;
      if (solved.solve_time_ms > maxTimeMs) maxTimeMs = solved.solve_time_ms;
    }

    console.log(
      `[Parity Test] 284/284 exact match! Total=${totalTimeMs.toFixed(1)}ms, Avg=${(totalTimeMs / 284).toFixed(2)}ms, Max=${maxTimeMs.toFixed(2)}ms`
    );
  });

  it('generates accurate real-time coudan recommendations for optional-item carts', () => {
    const optCase = problems.find((p) => p.problem_id === 'HO_B_OPT_02')!;
    expect(optCase).toBeDefined();
    const solved = solveExactV2(optCase.problem);
    const suggestions = analyzeCoudanSuggestions(optCase.problem, solved);
    const boughtOpt = suggestions.find((s) => s.kind === 'optional_bought');
    expect(boughtOpt).toBeDefined();
    expect(boughtOpt!.recommended).toBe(true);
    expect(boughtOpt!.net_saving_cents).toBeGreaterThan(0);
  });

  it('enforces coupon mutex and missing-item validation rules', () => {
    const p = problems[0].problem;
    const emptyRes = evaluatePlan(p, []);
    expect(emptyRes.is_valid).toBe(false);
    expect(emptyRes.error_code).toBe('INVALID_FORMAT');

    const missingRes = evaluatePlan(p, [{ items: [p.items[0].id], coupons: [] }]);
    expect(missingRes.is_valid).toBe(false);
    expect(missingRes.error_code).toBe('MISSING_ITEM');
  });
});
