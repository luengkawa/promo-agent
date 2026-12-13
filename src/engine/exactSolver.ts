/**
 * Promo-Agent 精确最优求解器 (Exact Solver V2 — TypeScript 1:1 复刻 exact_solver_v2.py)
 *
 * 100% 精确、无启发式近似，所有剪枝均基于严格可采纳数学下界：
 *  1. 店铺分解预计算 + 单店拆 2 份理论底价/最大非补贴额/可用券并集
 *  2. 单次结算预计算 + 望远镜差分逐券边际增益上界 gn[j]
 *  3. 1~3 笔结算四层无损剪枝（外层整块下界、单单下界、防一券多吃+拟阵/Hall 互斥组精准匹配、惰性帕累托+O(1) SOS-Min）
 *  4. 求解结束后通过 evaluatePlan 逐分双重校验，确保 0 误差。
 */

import type { CheckoutPlan, ProblemV2, SolverResultV2 } from '../types/promo';
import { activityDiscountCents, evaluatePlan } from './promoEngine';

const INF = 1e15;

function popcount32(x: number): number {
  let v = x | 0;
  v = v - ((v >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

function bitIndex(lsb: number): number {
  return 31 - Math.clz32(lsb);
}

interface StoreEntry {
  cm: number;
  eligible: number;
  goods: number;
  payable: number;
}

interface StorePrecomp {
  itemMask: number;
  entries: Map<number, StoreEntry[]>;
  minGoods2: Map<number, number>;
  maxAa2: Map<number, number>;
  maxUcpn: Map<number, number>;
}

function precomputeStores(problem: ProblemV2, conflictGroups: number[]): StorePrecomp[] {
  const storeNames = [...new Set(problem.stores.map((s) => s.store))].sort();
  const sIdx = new Map(storeNames.map((s, idx) => [s, idx]));
  const storeRuleMap = new Map(problem.stores.map((s) => [s.store, s]));
  const nStores = storeNames.length;

  const storeItems: number[][] = Array.from({ length: nStores }, () => []);
  problem.items.forEach((it, i) => {
    const idx = sIdx.get(it.store);
    if (idx !== undefined) storeItems[idx].push(i);
  });

  const storeCoupons: number[][] = Array.from({ length: nStores }, () => []);
  problem.coupons.forEach((c, j) => {
    const idx = sIdx.get(c.store);
    if (idx !== undefined) storeCoupons[idx].push(j);
  });

  const storeActs: Map<string, typeof problem.activities>[] = Array.from({ length: nStores }, () => new Map());
  const sortedActs = [...problem.activities].sort((a, b) => a.id.localeCompare(b.id));
  for (const a of sortedActs) {
    const idx = sIdx.get(a.store);
    if (idx === undefined) continue;
    const arr = storeActs[idx].get(a.category) || [];
    arr.push(a);
    storeActs[idx].set(a.category, arr);
  }

  const out: StorePrecomp[] = [];

  for (let si = 0; si < nStores; si++) {
    const sname = storeNames[si];
    const rule = storeRuleMap.get(sname) || { store: sname, free_threshold: 0, ship_fee: 0 };
    const iList = storeItems[si];
    const cList = storeCoupons[si];

    let imFull = 0;
    for (const i of iList) imFull |= 1 << i;

    const entries = new Map<number, StoreEntry[]>([[0, [{ cm: 0, eligible: 0, goods: 0, payable: 0 }]]]);
    const aaMap = new Map<number, number>([[0, 0]]);
    const subMap = new Map<number, number>([[0, 0]]);
    const ucMap = new Map<number, number>([[0, 0]]);
    const gList: number[] = [];

    const ni = iList.length;
    const nc = cList.length;
    const freeThrC = rule.free_threshold * 100;
    const shipFeeC = rule.ship_fee * 100;
    const actsByCat = storeActs[si];

    const totalLocalIm = 1 << ni;
    const totalLocalCm = 1 << nc;

    for (let localIm = 1; localIm < totalLocalIm; localIm++) {
      let gIm = 0;
      let subsidyCents = 0;
      let grossCents = 0;
      const byCat = new Map<string, number[]>();

      for (let b = 0; b < ni; b++) {
        if (localIm & (1 << b)) {
          const gi = iList[b];
          gIm |= 1 << gi;
          const it = problem.items[gi];
          const unitCents = Math.round(it.unit_price) * 100;
          if (it.subsidy) {
            subsidyCents += unitCents * it.qty;
          } else {
            grossCents += unitCents * it.qty;
            const arr = byCat.get(it.category) || [];
            for (let q = 0; q < it.qty; q++) arr.push(unitCents);
            byCat.set(it.category, arr);
          }
        }
      }

      let actDisc = 0;
      for (const [cat, prices] of byCat.entries()) {
        const acts = actsByCat.get(cat);
        if (!acts) continue;
        let bestD = 0;
        for (const a of acts) {
          const d = activityDiscountCents(a, prices);
          if (d > bestD) bestD = d;
        }
        actDisc += bestD;
      }

      const afterAct = grossCents - actDisc;
      aaMap.set(gIm, afterAct);
      subMap.set(gIm, subsidyCents);

      const lst: StoreEntry[] = [];
      let uc = 0;
      for (let localCm = 0; localCm < totalLocalCm; localCm++) {
        let gCm = 0;
        let cpnDisc = 0;
        let ok = true;
        for (let b = 0; b < nc; b++) {
          if (localCm & (1 << b)) {
            const gj = cList[b];
            const c = problem.coupons[gj];
            if (afterAct < c.threshold * 100) {
              ok = false;
              break;
            }
            gCm |= 1 << gj;
            cpnDisc += c.discount * 100;
          }
        }
        if (!ok) continue;
        if (conflictGroups.length > 0 && gCm !== 0) {
          let bad = false;
          for (const gm of conflictGroups) {
            if (popcount32(gCm & gm) >= 2) {
              bad = true;
              break;
            }
          }
          if (bad) continue;
        }
        uc |= gCm;
        const eligible = Math.max(0, afterAct - cpnDisc);
        const goodsAfterCpn = eligible + subsidyCents;
        const ship = goodsAfterCpn >= freeThrC ? 0 : shipFeeC;
        lst.push({ cm: gCm, eligible, goods: goodsAfterCpn, payable: goodsAfterCpn + ship });
      }
      entries.set(gIm, lst);
      ucMap.set(gIm, uc);
      gList.push(gIm);
    }

    const mg2 = new Map<number, number>([[0, 0]]);
    const maa2 = new Map<number, number>([[0, 0]]);
    const muc = new Map<number, number>([[0, 0]]);
    for (const gIm of gList) {
      let bestAa2 = aaMap.get(gIm)!;
      let worstAa2 = bestAa2;
      let maxU = ucMap.get(gIm)!;
      let subX = (gIm - 1) & gIm;
      while (subX > 0) {
        const v = aaMap.get(subX)! + aaMap.get(gIm ^ subX)!;
        if (v < bestAa2) bestAa2 = v;
        if (v > worstAa2) worstAa2 = v;
        maxU |= ucMap.get(subX)!;
        subX = (subX - 1) & gIm;
      }
      mg2.set(gIm, bestAa2 + subMap.get(gIm)!);
      maa2.set(gIm, worstAa2);
      muc.set(gIm, maxU);
    }

    out.push({ itemMask: imFull, entries, minGoods2: mg2, maxAa2: maa2, maxUcpn: muc });
  }

  return out;
}

function maskToCheckout(problem: ProblemV2, imask: number, cmask: number): CheckoutPlan {
  const items: string[] = [];
  for (let i = 0; i < problem.items.length; i++) {
    if (imask & (1 << i)) items.push(problem.items[i].id);
  }
  const coupons: string[] = [];
  for (let j = 0; j < problem.coupons.length; j++) {
    if (cmask & (1 << j)) coupons.push(problem.coupons[j].id);
  }
  return { items, coupons };
}

export function solveExactV2(problem: ProblemV2): SolverResultV2 {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const n = problem.items.length;
  const m = problem.coupons.length;

  if (n === 0) {
    throw new Error('购物车至少需要 1 件商品');
  }
  if (n > 17) {
    throw new Error(`精确位掩码求解器支持最多 17 条商品行（当前 ${n} 条）`);
  }
  if (m > 18) {
    throw new Error(`精确求解器支持最多 18 张优惠券（当前 ${m} 张）`);
  }

  let reqMask = 0;
  const optBits: number[] = [];
  let originalTotalCents = 0;
  for (let i = 0; i < n; i++) {
    const it = problem.items[i];
    if (it.optional) {
      optBits.push(i);
    } else {
      reqMask |= 1 << i;
      originalTotalCents += Math.round(it.unit_price) * 100 * it.qty;
    }
  }
  if (reqMask === 0) {
    throw new Error('购物车至少需要 1 件必买商品');
  }

  const groupMasks = new Map<string, number>();
  for (let j = 0; j < m; j++) {
    const g = problem.coupons[j].mutex_group;
    if (g) groupMasks.set(g, (groupMasks.get(g) || 0) | (1 << j));
  }
  const conflictGroups = [...groupMasks.values()].filter((gm) => popcount32(gm) >= 2);
  let cgUnion = 0;
  for (const gm of conflictGroups) cgUnion |= gm;
  const fullC = (1 << m) - 1;
  const nonCgMask = fullC ^ cgUnion;

  const numCmasks = 1 << m;
  let okCmask: Uint8Array | null = null;
  if (m <= 16 && conflictGroups.length > 0) {
    okCmask = new Uint8Array(numCmasks);
    for (let cm = 0; cm < numCmasks; cm++) {
      let ok = 1;
      for (const gm of conflictGroups) {
        if (popcount32(cm & gm) >= 2) {
          ok = 0;
          break;
        }
      }
      okCmask[cm] = ok;
    }
  }

  const storePre = precomputeStores(problem, conflictGroups);
  const csRule = problem.cross_store;
  const csEveryC = csRule ? csRule.every * 100 : 0;
  const csDiscC = csRule ? csRule.discount * 100 : 0;
  const csMaxT = csRule ? csRule.max_times : null;

  const paySpecs: Array<{ thr: number; disc: number; isBefore: boolean; mmask: number }> = [];
  let maxPayDisc = 0;
  const sortedPay = [...(problem.payment_promos || [])].sort((a, b) => a.id.localeCompare(b.id));
  for (const pp of sortedPay) {
    let mmask = 0;
    if (pp.mutex_coupon_groups && pp.mutex_coupon_groups.length > 0) {
      const mset = new Set(pp.mutex_coupon_groups);
      for (let j = 0; j < m; j++) {
        const g = problem.coupons[j].mutex_group;
        if (g && mset.has(g)) mmask |= 1 << j;
      }
    }
    const pdC = pp.discount * 100;
    if (pdC > maxPayDisc) maxPayDisc = pdC;
    paySpecs.push({
      thr: pp.threshold * 100,
      disc: pdC,
      isBefore: pp.base_stage === 'before_cross',
      mmask,
    });
  }
  const hasPay = paySpecs.length > 0;
  const hasCg = conflictGroups.length > 0;

  const numImasks = 1 << n;
  const minCost = new Float64Array(numImasks).fill(INF);
  const bestCmask = new Int32Array(numImasks);
  const p0Arr = new Float64Array(numImasks);
  const uArr = new Int32Array(numImasks);
  const outArr: Array<Array<[number, number]>> = new Array(numImasks);
  const minG2Arr = new Float64Array(numImasks);
  const maxAa2Arr = new Float64Array(numImasks);
  const maxUcArr = new Int32Array(numImasks);
  const gn = new Float64Array(m);

  for (let im = 1; im < numImasks; im++) {
    let combos: StoreEntry[] = [{ cm: 0, eligible: 0, goods: 0, payable: 0 }];
    let mg2Sum = 0;
    let maa2Sum = 0;
    let mucOr = 0;

    for (let si = 0; si < storePre.length; si++) {
      const sp = storePre[si];
      const subIm = im & sp.itemMask;
      if (subIm === 0) continue;
      mg2Sum += sp.minGoods2.get(subIm)!;
      maa2Sum += sp.maxAa2.get(subIm)!;
      mucOr |= sp.maxUcpn.get(subIm)!;
      const opts = sp.entries.get(subIm)!;

      if (opts.length === 1 && opts[0].cm === 0) {
        const o0 = opts[0];
        for (let k = 0; k < combos.length; k++) {
          combos[k] = {
            cm: combos[k].cm,
            eligible: combos[k].eligible + o0.eligible,
            goods: combos[k].goods + o0.goods,
            payable: combos[k].payable + o0.payable,
          };
        }
      } else {
        const nxt: StoreEntry[] = [];
        for (let ci = 0; ci < combos.length; ci++) {
          const c = combos[ci];
          for (let oi = 0; oi < opts.length; oi++) {
            const o = opts[oi];
            const ncm = c.cm | o.cm;
            if (hasCg) {
              if (okCmask) {
                if (!okCmask[ncm]) continue;
              } else if (o.cm !== 0 && c.cm !== 0) {
                let bad = false;
                for (const gm of conflictGroups) {
                  if (popcount32(ncm & gm) >= 2) {
                    bad = true;
                    break;
                  }
                }
                if (bad) continue;
              }
            }
            nxt.push({
              cm: ncm,
              eligible: c.eligible + o.eligible,
              goods: c.goods + o.goods,
              payable: c.payable + o.payable,
            });
          }
        }
        combos = nxt;
      }
    }

    minG2Arr[im] = mg2Sum;
    maxAa2Arr[im] = maa2Sum;
    maxUcArr[im] = mucOr;

    if (combos.length === 1) {
      const c0 = combos[0];
      let paySum = c0.payable;
      let cd = 0;
      if (csEveryC > 0 && c0.eligible >= csEveryC) {
        let t = Math.floor(c0.eligible / csEveryC);
        if (csMaxT !== null && t > csMaxT) t = csMaxT;
        cd = Math.min(t * csDiscC, c0.eligible);
        paySum -= cd;
      }
      if (hasPay) {
        const postCrossGoods = c0.goods > cd ? c0.goods - cd : 0;
        let bestPd = 0;
        for (const ps of paySpecs) {
          if (ps.mmask && (c0.cm & ps.mmask)) continue;
          const pbase = ps.isBefore ? c0.goods : postCrossGoods;
          if (pbase >= ps.thr) {
            const d = ps.disc <= postCrossGoods ? ps.disc : postCrossGoods;
            if (d > bestPd) bestPd = d;
          }
        }
        paySum -= bestPd;
      }
      minCost[im] = paySum;
      bestCmask[im] = c0.cm;
      p0Arr[im] = paySum;
      uArr[im] = c0.cm;
      outArr[im] = [[c0.cm, paySum]];
      continue;
    }

    const rawPairs: Array<[number, number]> = [];
    const mp = new Map<number, number>();
    let bestP = INF;
    let bestC = 0;
    let bestBc = m + 1;
    let uMask = 0;

    for (let ci = 0; ci < combos.length; ci++) {
      const c = combos[ci];
      let paySum = c.payable;
      let cd = 0;
      if (csEveryC > 0 && c.eligible >= csEveryC) {
        let t = Math.floor(c.eligible / csEveryC);
        if (csMaxT !== null && t > csMaxT) t = csMaxT;
        cd = Math.min(t * csDiscC, c.eligible);
        paySum -= cd;
      }
      if (hasPay) {
        const postCrossGoods = c.goods > cd ? c.goods - cd : 0;
        let bestPd = 0;
        for (const ps of paySpecs) {
          if (ps.mmask && (c.cm & ps.mmask)) continue;
          const pbase = ps.isBefore ? c.goods : postCrossGoods;
          if (pbase >= ps.thr) {
            const d = ps.disc <= postCrossGoods ? ps.disc : postCrossGoods;
            if (d > bestPd) bestPd = d;
          }
        }
        paySum -= bestPd;
      }
      rawPairs.push([c.cm, paySum]);
      mp.set(c.cm, paySum);
      uMask |= c.cm;
      if (paySum < bestP) {
        bestP = paySum;
        bestC = c.cm;
        bestBc = popcount32(c.cm);
      } else if (paySum === bestP) {
        const bcCur = popcount32(c.cm);
        if (bcCur < bestBc || (bcCur === bestBc && c.cm < bestC)) {
          bestC = c.cm;
          bestBc = bcCur;
        }
      }
    }

    for (let ri = 0; ri < rawPairs.length; ri++) {
      const [cm, paySum] = rawPairs[ri];
      if (cm !== 0) {
        const lsb = cm & -cm;
        const j = bitIndex(lsb);
        const prevCost = mp.get(cm ^ lsb);
        if (prevCost !== undefined) {
          const diff = prevCost - paySum;
          if (diff > gn[j]) gn[j] = diff;
        }
      }
    }

    minCost[im] = bestP;
    bestCmask[im] = bestC;
    p0Arr[im] = mp.get(0) ?? bestP;
    uArr[im] = uMask;
    outArr[im] = rawPairs;
  }

  const useGsTable = m <= 16;
  const gs = useGsTable ? new Float64Array(numCmasks) : new Float64Array(0);
  const gsNonCg = useGsTable ? new Float64Array(numCmasks) : new Float64Array(0);
  if (useGsTable) {
    for (let cm = 1; cm < numCmasks; cm++) {
      const lsb = cm & -cm;
      gs[cm] = gs[cm ^ lsb] + gn[bitIndex(lsb)];
    }
    for (let cm = 0; cm < numCmasks; cm++) {
      gsNonCg[cm] = gs[cm & nonCgMask];
    }
  }

  const sumGn = (mask: number): number => {
    if (useGsTable) return gs[mask];
    let tot = 0;
    let x = mask;
    while (x !== 0) {
      const lsb = x & -x;
      tot += gn[bitIndex(lsb)];
      x ^= lsb;
    }
    return tot;
  };

  const cgSorted = conflictGroups.map((gm) => {
    const items: Array<[number, number]> = [];
    for (let j = 0; j < m; j++) {
      if (((gm >> j) & 1) && gn[j] > 0) items.push([gn[j], 1 << j]);
    }
    items.sort((a, b) => b[0] - a[0]);
    return { gm, items };
  });

  // Candidate full masks including optional items
  const targetMasks: number[] = [reqMask];
  for (const ob of optBits) {
    const bit = 1 << ob;
    const len = targetMasks.length;
    for (let i = 0; i < len; i++) targetMasks.push(targetMasks[i] | bit);
  }

  // 1-checkout optimal
  let s1Cost = INF;
  let s1Tm = reqMask;
  let s1Cm = 0;
  for (const tm of targetMasks) {
    const c0 = minCost[tm];
    if (c0 < s1Cost) {
      s1Cost = c0;
      s1Tm = tm;
      s1Cm = bestCmask[tm];
    }
  }

  let bestCost = s1Cost;
  let bestPlanMasks: Array<[number, number]> = [[s1Tm, s1Cm]];

  const paretoCache = new Map<number, Array<[number, number]>>();
  const sosCache = new Map<number, { bc: Float64Array; bm: Int32Array }>();
  const useSos = m <= 14;

  const getPareto = (im: number): Array<[number, number]> => {
    const cached = paretoCache.get(im);
    if (cached) return cached;
    const raw = outArr[im];
    if (raw.length <= 1) {
      paretoCache.set(im, raw);
      return raw;
    }
    const sorted = [...raw].sort((a, b) => a[1] - b[1] || popcount32(a[0]) - popcount32(b[0]) || a[0] - b[0]);
    const kept: Array<[number, number]> = [];
    for (const [cm, cost] of sorted) {
      let dominated = false;
      for (const [kcm, kcost] of kept) {
        if (kcost <= cost && (kcm & cm) === kcm) {
          dominated = true;
          break;
        }
      }
      if (!dominated) kept.push([cm, cost]);
    }
    paretoCache.set(im, kept);
    return kept;
  };

  const getSos = (im: number): { bc: Float64Array; bm: Int32Array } => {
    const cached = sosCache.get(im);
    if (cached) return cached;
    const bc = new Float64Array(numCmasks).fill(INF);
    const bm = new Int32Array(numCmasks);
    for (const [cm, cost] of outArr[im]) {
      bc[cm] = cost;
      bm[cm] = cm;
    }
    const um = uArr[im];
    if (um !== 0) {
      const bits: number[] = [];
      for (let j = 0; j < m; j++) {
        if ((um >> j) & 1) bits.push(1 << j);
      }
      const subs: number[] = [0];
      for (const bit of bits) {
        const len = subs.length;
        for (let i = 0; i < len; i++) subs.push(subs[i] | bit);
      }
      for (const bit of bits) {
        for (let i = 0; i < subs.length; i++) {
          const s = subs[i];
          if (s & bit) {
            const prev = s ^ bit;
            if (bc[prev] < bc[s]) {
              bc[s] = bc[prev];
              bm[s] = bm[prev];
            }
          }
        }
      }
    }
    const res = { bc, bm };
    sosCache.set(im, res);
    return res;
  };

  // 2-checkout search
  if (problem.max_checkouts >= 2) {
    for (const tFull of targetMasks) {
      if (popcount32(tFull) < 2) continue;
      const anchor = tFull & -tFull;
      const rest = tFull ^ anchor;
      let sub = rest;
      while (sub > 0) {
        const m1 = anchor | (rest ^ sub);
        const m2 = sub;
        sub = (sub - 1) & rest;

        const tot = minCost[m1] + minCost[m2];
        if (tot >= bestCost) continue;

        const u1 = uArr[m1];
        const u2 = uArr[m2];
        const u12 = u1 | u2;
        let sav = useGsTable ? gsNonCg[u12] : sumGn(u12 & nonCgMask);
        if (hasCg) {
          for (const { gm, items: gList } of cgSorted) {
            const ug = u12 & gm;
            if (!ug) continue;
            if ((ug & (ug - 1)) === 0) {
              sav += useGsTable ? gs[ug] : sumGn(ug);
              continue;
            }
            let nb1 = 0;
            let cnt = 0;
            for (const [val, bit] of gList) {
              if (ug & bit) {
                const nb = (u1 & bit ? 1 : 0) | (u2 & bit ? 2 : 0);
                if (cnt === 0) {
                  nb1 = nb;
                  cnt = 1;
                  sav += val;
                } else if ((nb1 | nb) === 3) {
                  sav += val;
                  break;
                }
              }
            }
          }
        }
        if (p0Arr[m1] + p0Arr[m2] - sav >= bestCost) continue;

        const c1Best = bestCmask[m1];
        const c2Best = bestCmask[m2];
        if ((c1Best & c2Best) === 0) {
          bestCost = tot;
          bestPlanMasks = [
            [m1, c1Best],
            [m2, c2Best],
          ];
          continue;
        }

        if (useSos) {
          const [aM, bM] = outArr[m1].length > outArr[m2].length ? [m2, m1] : [m1, m2];
          const pA = getPareto(aM);
          const { bc: bcB, bm: bmB } = getSos(bM);
          const ub = uArr[bM];
          const bMin = minCost[bM];
          for (const [c1, p1] of pA) {
            if (p1 + bMin >= bestCost) break;
            const remB = (fullC ^ c1) & ub;
            const cand = p1 + bcB[remB];
            if (cand < bestCost) {
              bestCost = cand;
              bestPlanMasks = [
                [aM, c1],
                [bM, bmB[remB]],
              ];
            }
          }
        } else {
          const p1List = getPareto(m1);
          const p2List = getPareto(m2);
          const m2Min = minCost[m2];
          for (const [c1, p1] of p1List) {
            if (p1 + m2Min >= bestCost) break;
            for (const [c2, p2] of p2List) {
              if (p1 + p2 >= bestCost) break;
              if ((c1 & c2) === 0) {
                bestCost = p1 + p2;
                bestPlanMasks = [
                  [m1, c1],
                  [m2, c2],
                ];
              }
            }
          }
        }
      }
    }
  }

  // 3-checkout search
  if (problem.max_checkouts >= 3) {
    const multiTf = targetMasks.length > 1;
    const mc2Cache = new Map<number, number>();
    const twoPayCap = 2 * maxPayDisc;
    const twoCsMaxT = csMaxT !== null ? 2 * csMaxT : null;

    for (const tFull of targetMasks) {
      if (popcount32(tFull) < 3) continue;
      const anchor = tFull & -tFull;
      const rest = tFull ^ anchor;
      let rem = rest;
      while (rem > 0) {
        if (popcount32(rem) >= 2) {
          const m1 = tFull ^ rem;
          const p1Min = minCost[m1];
          if (p1Min < bestCost) {
            if (multiTf) {
              const cachedMc2 = mc2Cache.get(rem);
              if (cachedMc2 !== undefined && p1Min + cachedMc2 >= bestCost) {
                rem = (rem - 1) & rest;
                continue;
              }
            }

            let cs2Cap = 0;
            if (csEveryC > 0) {
              let maxTRm = Math.floor(maxAa2Arr[rem] / csEveryC);
              if (twoCsMaxT !== null && maxTRm > twoCsMaxT) maxTRm = twoCsMaxT;
              cs2Cap = maxTRm * csDiscC;
            }
            const p0RmLb = minG2Arr[rem] - cs2Cap - twoPayCap;
            const u1 = uArr[m1];
            const urm = maxUcArr[rem];
            const uAll = u1 | urm;
            let savAll = useGsTable ? gsNonCg[uAll] : sumGn(uAll & nonCgMask);
            if (hasCg) {
              for (const { gm, items: gList } of cgSorted) {
                const ug = uAll & gm;
                if (!ug) continue;
                if ((ug & (ug - 1)) === 0) {
                  savAll += useGsTable ? gs[ug] : sumGn(ug);
                  continue;
                }
                let nb1 = 0;
                let nb2 = 0;
                let cnt = 0;
                for (const [val, bit] of gList) {
                  if (ug & bit) {
                    const nb = (u1 & bit ? 1 : 0) | (urm & bit ? 6 : 0);
                    if (cnt === 0) {
                      nb1 = nb;
                      cnt = 1;
                      savAll += val;
                    } else if (cnt === 1) {
                      if (popcount32(nb1 | nb) >= 2) {
                        nb2 = nb;
                        cnt = 2;
                        savAll += val;
                      }
                    } else {
                      if (
                        (nb1 | nb2 | nb) === 7 &&
                        popcount32(nb1 | nb) >= 2 &&
                        popcount32(nb2 | nb) >= 2
                      ) {
                        savAll += val;
                        break;
                      }
                    }
                  }
                }
              }
            }
            const p01 = p0Arr[m1];
            if (p01 + p0RmLb - savAll >= bestCost) {
              rem = (rem - 1) & rest;
              continue;
            }

            const lsb = rem & -rem;
            const remNoLsb = rem ^ lsb;
            const c1Best = bestCmask[m1];
            let localMc2 = INF;
            let s = remNoLsb;
            while (s > 0) {
              s = (s - 1) & remNoLsb;
              const m2 = lsb | s;
              const m3 = rem ^ m2;
              const m23Min = minCost[m2] + minCost[m3];
              if (multiTf && m23Min < localMc2) localMc2 = m23Min;

              const tot = p1Min + m23Min;
              if (tot >= bestCost) continue;

              const u2 = uArr[m2];
              const u3 = uArr[m3];
              const u123 = u1 | u2 | u3;
              let sav = useGsTable ? gsNonCg[u123] : sumGn(u123 & nonCgMask);
              if (hasCg) {
                for (const { gm, items: gList } of cgSorted) {
                  const ug = u123 & gm;
                  if (!ug) continue;
                  if ((ug & (ug - 1)) === 0) {
                    sav += useGsTable ? gs[ug] : sumGn(ug);
                    continue;
                  }
                  let nb1 = 0;
                  let nb2 = 0;
                  let cnt = 0;
                  for (const [val, bit] of gList) {
                    if (ug & bit) {
                      const nb = (u1 & bit ? 1 : 0) | (u2 & bit ? 2 : 0) | (u3 & bit ? 4 : 0);
                      if (cnt === 0) {
                        nb1 = nb;
                        cnt = 1;
                        sav += val;
                      } else if (cnt === 1) {
                        if (popcount32(nb1 | nb) >= 2) {
                          nb2 = nb;
                          cnt = 2;
                          sav += val;
                        }
                      } else {
                        if (
                          (nb1 | nb2 | nb) === 7 &&
                          popcount32(nb1 | nb) >= 2 &&
                          popcount32(nb2 | nb) >= 2
                        ) {
                          sav += val;
                          break;
                        }
                      }
                    }
                  }
                }
              }
              if (p01 + p0Arr[m2] + p0Arr[m3] - sav >= bestCost) continue;

              const c2Best = bestCmask[m2];
              const c3Best = bestCmask[m3];
              if (!((c1Best & c2Best) || ((c1Best | c2Best) & c3Best))) {
                bestCost = tot;
                bestPlanMasks = [
                  [m1, c1Best],
                  [m2, c2Best],
                  [m3, c3Best],
                ];
                continue;
              }

              let x0 = m1,
                x1 = m2,
                x2 = m3;
              let l0 = outArr[x0].length,
                l1 = outArr[x1].length,
                l2 = outArr[x2].length;
              if (l0 > l1) {
                [x0, x1] = [x1, x0];
                [l0, l1] = [l1, l0];
              }
              if (l1 > l2) {
                [x1, x2] = [x2, x1];
                [l1, l2] = [l2, l1];
                if (l0 > l1) [x0, x1] = [x1, x0];
              }

              const pX0 = getPareto(x0);
              const pX1 = getPareto(x1);
              const x1Min = minCost[x1];
              const x2Min = minCost[x2];
              const x12Min = x1Min + x2Min;
              const p0X12 = p0Arr[x1] + p0Arr[x2];
              const ux12 = uArr[x1] | uArr[x2];
              const ux2 = uArr[x2];

              if (useSos) {
                const { bc: bc2, bm: bm2 } = getSos(x2);
                for (const [c0, p0V] of pX0) {
                  if (p0V + x12Min >= bestCost) break;
                  const rem12 = fullC ^ c0;
                  const u12R = ux12 & rem12;
                  if (p0V + p0X12 - (useGsTable ? gs[u12R] : sumGn(u12R)) >= bestCost) continue;
                  for (const [c1, p1V] of pX1) {
                    const p01v = p0V + p1V;
                    if (p01v + x2Min >= bestCost) break;
                    if (c0 & c1) continue;
                    const rem2 = (rem12 ^ c1) & ux2;
                    const cand = p01v + bc2[rem2];
                    if (cand < bestCost) {
                      bestCost = cand;
                      bestPlanMasks = [
                        [x0, c0],
                        [x1, c1],
                        [x2, bm2[rem2]],
                      ];
                    }
                  }
                }
              } else {
                const pX2 = getPareto(x2);
                for (const [c0, p0V] of pX0) {
                  if (p0V + x12Min >= bestCost) break;
                  for (const [c1, p1V] of pX1) {
                    const p01v = p0V + p1V;
                    if (p01v + x2Min >= bestCost) break;
                    if (c0 & c1) continue;
                    const c01 = c0 | c1;
                    for (const [c2, p2V] of pX2) {
                      if (p01v + p2V >= bestCost) break;
                      if ((c01 & c2) === 0) {
                        bestCost = p01v + p2V;
                        bestPlanMasks = [
                          [x0, c0],
                          [x1, c1],
                          [x2, c2],
                        ];
                      }
                    }
                  }
                }
              }
            }
            if (multiTf && !mc2Cache.has(rem)) mc2Cache.set(rem, localMc2);
          }
        }
        rem = (rem - 1) & rest;
      }
    }
  }

  const singlePlan = [maskToCheckout(problem, s1Tm, s1Cm)];
  const optPlan = bestPlanMasks.map(([im, cm]) => maskToCheckout(problem, im, cm));
  const optEval = evaluatePlan(problem, optPlan);
  const singleEval = evaluatePlan(problem, singlePlan);
  const exactVerified = optEval.is_valid && optEval.total_cents === bestCost;
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    original_total_cents: originalTotalCents,
    single_checkout_total_cents: s1Cost,
    optimal_total_cents: bestCost,
    split_saving_cents: s1Cost - bestCost,
    total_saving_vs_original_cents: originalTotalCents - bestCost,
    optimal_num_checkouts: optPlan.length,
    optimal_checkouts: optPlan,
    single_checkout_plan: singlePlan,
    optimal_eval: optEval,
    single_eval: singleEval,
    solve_time_ms: Number((t1 - t0).toFixed(2)),
    exact_verified: exactVerified,
  };
}
