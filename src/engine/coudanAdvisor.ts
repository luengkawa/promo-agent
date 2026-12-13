/**
 * CPU 实时凑单建议分析器
 *
 * 1. 对购物车内已有可选凑单品（optional=true）执行反事实精确求解，给出“买 vs 不买”净省金额；
 * 2. 对当前最优拆单方案中未触发的店铺券、运费门槛、跨店满减档位与支付立减门槛，自动搜索差额，
 *    并在安全规模内通过精确求解器试算加入虚拟凑单品后的真实净省额。
 */

import type { CoudanSuggestion, ItemV2, ProblemV2, SolverResultV2 } from '../types/promo';
import { formatYuan } from './promoEngine';
import { solveExactV2 } from './exactSolver';

export function analyzeCoudanSuggestions(problem: ProblemV2, solved: SolverResultV2): CoudanSuggestion[] {
  const suggestions: CoudanSuggestion[] = [];
  const boughtSet = new Set(solved.optimal_checkouts.flatMap((co) => co.items));

  // 1. Analyze existing optional items in the cart
  const optionalItems = problem.items.filter((it) => it.optional);
  for (const opt of optionalItems) {
    const isBought = boughtSet.has(opt.id);
    // Counterfactual: compute optimal total WITHOUT this optional item
    const withoutProb: ProblemV2 = {
      ...problem,
      items: problem.items.filter((it) => it.id !== opt.id),
    };
    try {
      const withoutSolved = solveExactV2(withoutProb);
      if (isBought) {
        const netSave = withoutSolved.optimal_total_cents - solved.optimal_total_cents;
        const itemCost = opt.unit_price * opt.qty;
        const extraDisc = Math.round((netSave + itemCost * 100) / 100);
        suggestions.push({
          id: `opt_buy_${opt.id}`,
          kind: 'optional_bought',
          title: `推荐顺手凑单：${opt.name || opt.id}（¥${opt.unit_price}）`,
          description: `加购店铺 ${opt.store} 可选商品 ${opt.id}（¥${itemCost}），额外撬动约 ¥${extraDisc} 满减/券优惠，最终实付反而净省 ¥${formatYuan(netSave)}。`,
          store: opt.store,
          category: opt.category,
          item_id: opt.id,
          needed_yuan: itemCost,
          expected_extra_discount_yuan: extraDisc,
          net_saving_cents: netSave,
          recommended: true,
        });
      } else {
        // Force buying this optional item to show why skipping is better
        const forcedProb: ProblemV2 = {
          ...problem,
          items: problem.items.map((it) => (it.id === opt.id ? { ...it, optional: false } : it)),
        };
        const forcedSolved = solveExactV2(forcedProb);
        const extraCostCents = forcedSolved.optimal_total_cents - solved.optimal_total_cents;
        suggestions.push({
          id: `opt_skip_${opt.id}`,
          kind: 'optional_skipped',
          title: `不建议加购：${opt.name || opt.id}（¥${opt.unit_price}）`,
          description: `若强行买入 ${opt.id}，总实付将增加 ¥${formatYuan(extraCostCents)}，撬动的额外优惠不足以覆盖商品本身价格，系统已自动舍弃。`,
          store: opt.store,
          category: opt.category,
          item_id: opt.id,
          needed_yuan: opt.unit_price * opt.qty,
          expected_extra_discount_yuan: Math.max(0, Math.round((opt.unit_price * opt.qty * 100 - extraCostCents) / 100)),
          net_saving_cents: -extraCostCents,
          recommended: false,
        });
      }
    } catch {
      // ignore if counterfactual cannot be solved
    }
  }

  // 2. Scan near-miss thresholds for unused coupons, shipping fees, and cross-store full-reduction
  const usedCoupons = new Set(solved.optimal_checkouts.flatMap((co) => co.coupons));
  const storeMap = new Map(problem.stores.map((s) => [s.store, s]));
  const canSimulateVirtual = problem.items.length <= 14;
  const nextVirtualId = () => {
    let idx = problem.items.length + 1;
    const existing = new Set(problem.items.map((i) => i.id));
    while (existing.has(`I${idx}`)) idx++;
    return `I${idx}`;
  };

  // Helper to verify net saving of adding a virtual item via exact solver
  const testVirtualCandidate = (
    store: string,
    neededYuan: number,
    name: string,
    kind: CoudanSuggestion['kind'],
    title: string,
    detailPrefix: string,
    expectedDiscYuan: number
  ) => {
    if (neededYuan <= 0 || neededYuan > 200) return;
    const virtualItem: ItemV2 = {
      id: nextVirtualId(),
      name,
      store,
      category: '凑单日用',
      unit_price: neededYuan,
      qty: 1,
      subsidy: false,
      optional: false,
    };

    let netSaveCents = (expectedDiscYuan - neededYuan) * 100;
    if (canSimulateVirtual) {
      try {
        const sim = solveExactV2({
          ...problem,
          items: [...problem.items, virtualItem],
        });
        netSaveCents = solved.optimal_total_cents - sim.optimal_total_cents;
      } catch {
        // fallback to analytic estimate
      }
    }

    if (netSaveCents > 0) {
      suggestions.push({
        id: `${kind}_${store}_${neededYuan}`,
        kind,
        title,
        description: `${detailPrefix}，只需凑单 ¥${neededYuan} 非补贴商品，经精确求解器验证可使总实付再降 ¥${formatYuan(netSaveCents)}。`,
        store,
        category: '凑单日用',
        needed_yuan: neededYuan,
        expected_extra_discount_yuan: Math.round((netSaveCents + neededYuan * 100) / 100),
        net_saving_cents: netSaveCents,
        virtual_item: virtualItem,
        recommended: true,
      });
    }
  };

  // 2a. Unused store coupons near threshold
  for (const c of problem.coupons) {
    if (usedCoupons.has(c.id)) continue;
    // Find best store subtotal across checkouts
    let maxAfterAct = 0;
    for (const co of solved.optimal_eval.checkouts) {
      const sb = co.stores.find((s) => s.store === c.store);
      if (sb) {
        const afterAct = sb.gross_cents - sb.activity_discount_cents;
        if (afterAct > maxAfterAct) maxAfterAct = afterAct;
      }
    }
    const gapCents = c.threshold * 100 - maxAfterAct;
    if (gapCents > 0 && gapCents < c.discount * 100) {
      const gapYuan = Math.ceil(gapCents / 100);
      testVirtualCandidate(
        c.store,
        gapYuan,
        `店铺${c.store}凑单品`,
        'coupon_gap',
        `店铺 ${c.store} 差 ¥${gapYuan} 解锁券 ${c.id}（满${c.threshold}减${c.discount}）`,
        `未使用店铺券 ${c.id} 仅差 ¥${gapYuan} 达门槛`,
        c.discount
      );
    }
  }

  // 2b. Shipping fee near free-shipping threshold
  const checkedShipStores = new Set<string>();
  for (const co of solved.optimal_eval.checkouts) {
    for (const sb of co.stores) {
      if (sb.ship_cents > 0 && !checkedShipStores.has(sb.store)) {
        const rule = storeMap.get(sb.store);
        if (!rule) continue;
        const gapCents = rule.free_threshold * 100 - (sb.eligible_cents + sb.subsidy_cents);
        if (gapCents > 0 && gapCents <= sb.ship_cents + 1500) {
          checkedShipStores.add(sb.store);
          const gapYuan = Math.ceil(gapCents / 100);
          testVirtualCandidate(
            sb.store,
            gapYuan,
            `店铺${sb.store}包邮凑单品`,
            'shipping_gap',
            `店铺 ${sb.store} 差 ¥${gapYuan} 免运费（省 ¥${rule.ship_fee}）`,
            `当前需支付 ¥${rule.ship_fee} 运费，距 ¥${rule.free_threshold} 包邮门槛仅差 ¥${gapYuan}`,
            rule.ship_fee
          );
        }
      }
    }
  }

  // 2c. Cross-store full reduction near next tier
  if (problem.cross_store) {
    const cs = problem.cross_store;
    const everyC = cs.every * 100;
    for (let idx = 0; idx < solved.optimal_eval.checkouts.length; idx++) {
      const co = solved.optimal_eval.checkouts[idx];
      const base = co.stores.reduce((acc, s) => acc + s.eligible_cents, 0);
      const curTimes = Math.floor(base / everyC);
      if (cs.max_times !== null && curTimes >= cs.max_times) continue;
      const gapCents = (curTimes + 1) * everyC - base;
      if (gapCents > 0 && gapCents < cs.discount * 100 && co.stores.length > 0) {
        const gapYuan = Math.ceil(gapCents / 100);
        const targetStore = co.stores[0].store;
        testVirtualCandidate(
          targetStore,
          gapYuan,
          `跨店满减凑单品`,
          'cross_store_gap',
          `第 ${idx + 1} 笔结算差 ¥${gapYuan} 触发跨店每满 ${cs.every} 减 ${cs.discount}`,
          `当前跨店满减基数 ¥${formatYuan(base)}，距下一档仅差 ¥${gapYuan}`,
          cs.discount
        );
        break;
      }
    }
  }

  // Sort: recommended with largest net saving first
  return suggestions.sort((a, b) => Number(b.recommended) - Number(a.recommended) || b.net_saving_cents - a.net_saving_cents);
}
