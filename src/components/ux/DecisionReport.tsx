import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Package,
  Scissors,
  Sparkles,
  Tag,
  Ticket,
  Truck,
} from 'lucide-react';
import type {
  ProblemV2,
  ProvenanceMode,
  RegisteredVersion,
  SolverResultV2,
  VersionRecord,
} from '../../types/promo';
import { describeActivity, formatCurrency, formatYuan } from '../../engine/promoEngine';
import { ProvenanceBadge } from '../ProvenanceBadge';

interface DecisionReportProps {
  problem: ProblemV2;
  solved: SolverResultV2;
  provenance: ProvenanceMode;
  activeVersion?: RegisteredVersion;
  modelRecord?: VersionRecord | null;
  isEdited: boolean;
}

export const DecisionReport: React.FC<DecisionReportProps> = ({
  problem,
  solved,
  provenance,
  activeVersion,
  modelRecord,
  isEdited,
}) => {
  const [showSingleDiff, setShowSingleDiff] = useState(false);

  const itemMap = new Map(problem.items.map((i) => [i.id, i]));
  const couponMap = new Map(problem.coupons.map((c) => [c.id, c]));
  const actMap = new Map(problem.activities.map((a) => [a.id, a]));

  // Aggregate total savings breakdown across optimal checkouts
  let actDiscTotal = 0;
  let cpnDiscTotal = 0;
  let crossDiscTotal = 0;
  let payDiscTotal = 0;
  let shipTotal = 0;
  let grossPurchasedTotal = 0;

  for (const co of solved.optimal_eval.checkouts) {
    crossDiscTotal += co.cross_discount_cents;
    payDiscTotal += co.payment_discount_cents;
    for (const s of co.stores) {
      grossPurchasedTotal += s.gross_cents + s.subsidy_cents;
      actDiscTotal += s.activity_discount_cents;
      cpnDiscTotal += s.coupon_discount_cents;
      shipTotal += s.ship_cents;
    }
  }

  const totalDisc = actDiscTotal + cpnDiscTotal + crossDiscTotal + payDiscTotal;
  const savingPct =
    solved.original_total_cents > 0
      ? ((solved.total_saving_vs_original_cents / solved.original_total_cents) * 100).toFixed(1)
      : '0.0';

  const provenanceDetail =
    provenance === 'CPU_REALTIME'
      ? `耗时 ${solved.solve_time_ms.toFixed(1)} ms · 整数分零误差`
      : activeVersion
        ? `${activeVersion.short_name} · 离线真值复验`
        : undefined;

  return (
    <div className="space-y-4">
      {/* Hero Decision Summary Card */}
      <div className="card-elevated rounded-2xl p-5 sm:p-6 bg-gradient-to-br from-white via-white to-[#FFF8F6]">
        <div className="flex items-center justify-between gap-2 flex-wrap mb-4">
          <ProvenanceBadge mode={provenance} detail={provenanceDetail} size="md" />
          <span className="text-[11px] font-mono text-slate-400">
            {solved.exact_verified ? '✓ 整数分引擎复算 0 误差' : '校验异常'}
          </span>
        </div>

        {/* Big Numbers Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
          <div className="sm:col-span-5">
            <div className="text-xs font-medium text-slate-500 mb-1">全局最优总实付</div>
            <div className="flex items-baseline gap-2.5">
              <span className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-950 tabular-nums">
                {formatCurrency(solved.optimal_total_cents)}
              </span>
              <span className="text-xs text-slate-400 line-through tabular-nums">
                必买原价 {formatCurrency(solved.original_total_cents)}
              </span>
            </div>
          </div>

          <div className="sm:col-span-7 grid grid-cols-3 gap-2.5">
            <div className="p-3 rounded-xl bg-[#FEF2F0] border border-[#E54D2E]/15">
              <div className="text-[11px] text-[#B9381E] font-medium">累计立省</div>
              <div className="text-base sm:text-lg font-bold text-[#E54D2E] tabular-nums mt-0.5">
                {formatCurrency(Math.max(0, solved.total_saving_vs_original_cents))}
              </div>
              <div className="text-[10px] text-[#B9381E]/80 tabular-nums">省 {savingPct}%</div>
            </div>

            <div className="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200/70">
              <div className="text-[11px] text-emerald-800 font-medium">拆单额外省</div>
              <div className="text-base sm:text-lg font-bold text-emerald-700 tabular-nums mt-0.5">
                {formatCurrency(Math.max(0, solved.split_saving_cents))}
              </div>
              <div className="text-[10px] text-emerald-700/80 tabular-nums">
                {solved.split_saving_cents > 0 ? '优于直接合买' : '合买已最优'}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="text-[11px] text-slate-600 font-medium">最优拆单数</div>
              <div className="text-base sm:text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                {solved.optimal_num_checkouts} 笔结算
              </div>
              <div className="text-[10px] text-slate-500 tabular-nums">
                上限 {problem.max_checkouts} 笔
              </div>
            </div>
          </div>
        </div>

        {/* Waterfall Discount Composition Strip */}
        <div className="mt-5 pt-4 border-t border-slate-900/[0.06]">
          <div className="flex items-center justify-between text-[11px] text-slate-500 mb-2">
            <span>账单构成拆解（含已选购商品合计 {formatCurrency(grossPurchasedTotal)}）</span>
            <span className="tabular-nums font-medium text-slate-700">
              优惠总计 -{formatCurrency(totalDisc)} · 运费 +{formatCurrency(shipTotal)}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs tabular-nums">
            <div className="px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200/60">
              <div className="text-[10px] text-slate-500">件数活动直减</div>
              <div className="font-semibold text-slate-900 mt-0.5">-{formatCurrency(actDiscTotal)}</div>
            </div>
            <div className="px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200/60">
              <div className="text-[10px] text-slate-500">店铺优惠券</div>
              <div className="font-semibold text-slate-900 mt-0.5">-{formatCurrency(cpnDiscTotal)}</div>
            </div>
            <div className="px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200/60">
              <div className="text-[10px] text-slate-500">跨店满减</div>
              <div className="font-semibold text-slate-900 mt-0.5">-{formatCurrency(crossDiscTotal)}</div>
            </div>
            <div className="px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200/60">
              <div className="text-[10px] text-slate-500">支付立减</div>
              <div className="font-semibold text-slate-900 mt-0.5">-{formatCurrency(payDiscTotal)}</div>
            </div>
            <div className="px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200/60 col-span-2 sm:col-span-1">
              <div className="text-[10px] text-slate-500">总运费</div>
              <div className={`font-semibold mt-0.5 ${shipTotal === 0 ? 'text-emerald-700' : 'text-slate-900'}`}>
                {shipTotal === 0 ? '¥0.00 免邮' : `+${formatCurrency(shipTotal)}`}
              </div>
            </div>
          </div>
        </div>

        {/* Historical Replay Model Performance Banner */}
        {!isEdited && modelRecord && activeVersion && (
          <div
            className={`mt-4 p-3 rounded-xl border text-xs flex items-center justify-between gap-3 flex-wrap ${
              modelRecord.strict_opt
                ? 'bg-blue-50/70 border-blue-200/80 text-blue-950'
                : 'bg-amber-50/80 border-amber-200 text-amber-950'
            }`}
          >
            <div className="flex items-center gap-2 flex-wrap">
              <CheckCircle2
                className={`w-4 h-4 shrink-0 ${modelRecord.strict_opt ? 'text-blue-600' : 'text-amber-600'}`}
              />
              <span>
                <strong>{activeVersion.short_name}</strong> 历史回放实测：
                {modelRecord.strict_opt ? (
                  <strong className="text-emerald-700 ml-1">精确命中全局最优（误差 ¥0.00）</strong>
                ) : (
                  <strong className="text-amber-800 ml-1">
                    {modelRecord.legal_ok && modelRecord.delta_cents != null
                      ? `合法但次优（多付 ¥${formatYuan(modelRecord.delta_cents)}）`
                      : `提交失败 (${modelRecord.error_code || 'INVALID'})`}
                  </strong>
                )}
              </span>
              {modelRecord.v25_repair?.accepted && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-semibold">
                  <Sparkles className="w-3 h-3" /> v2.5 冻结修复救回
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-600 tabular-nums flex items-center gap-3">
              <span>尝试 {modelRecord.attempts_used} 次{modelRecord.early_stopped ? '（早停）' : ''}</span>
              <span>工具调用 {modelRecord.python_calls + modelRecord.promo_calls} 次</span>
              {modelRecord.assistant_tokens > 0 && <span>{modelRecord.assistant_tokens} tok</span>}
            </div>
          </div>
        )}
      </div>

      {/* Optimal Split-Order Cards */}
      <div className="card-elevated rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Scissors className="w-4 h-4 text-[#E54D2E]" />
            <h3 className="text-sm font-semibold text-slate-900">
              最优拆单结算方案（共 {solved.optimal_num_checkouts} 笔结算）
            </h3>
          </div>

          <button
            type="button"
            onClick={() => setShowSingleDiff((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/80 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
          >
            <span>对比：不拆单直接合买（{formatCurrency(solved.single_checkout_total_cents)}）</span>
            {showSingleDiff ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Single-checkout counterfactual comparison */}
        {showSingleDiff && (
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/90 text-xs space-y-2">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="font-semibold text-slate-800">若全部合为一单结算（单笔最优用券）</span>
              <div className="flex items-center gap-2 tabular-nums">
                <span className="text-slate-500">合买实付</span>
                <span className="font-bold text-slate-900">{formatCurrency(solved.single_checkout_total_cents)}</span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                <span className="text-emerald-700 font-semibold">
                  拆单后省 {formatCurrency(Math.max(0, solved.split_saving_cents))}
                </span>
              </div>
            </div>
            {solved.single_eval.checkouts[0] && (
              <div className="text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                <span>
                  合买仅能用券：
                  {solved.single_eval.checkouts[0].coupons.length > 0
                    ? solved.single_eval.checkouts[0].coupons.join(', ')
                    : '无'}
                </span>
                <span>跨店满减：{formatCurrency(solved.single_eval.checkouts[0].cross_discount_cents)}</span>
                {solved.single_eval.checkouts[0].applied_payment_promo && (
                  <span>
                    支付立减：{solved.single_eval.checkouts[0].applied_payment_promo} (-
                    {formatCurrency(solved.single_eval.checkouts[0].payment_discount_cents)})
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {/* Individual Checkout Cards */}
        <div className="space-y-3">
          {solved.optimal_eval.checkouts.map((co, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-slate-200/90 bg-[#FCFCFA] overflow-hidden"
            >
              {/* Checkout Header */}
              <div className="px-4 py-2.5 bg-slate-900/[0.03] border-b border-slate-200/70 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-slate-900 text-white text-[11px] font-bold tabular-nums">
                    {idx + 1}
                  </span>
                  <span className="text-xs font-semibold text-slate-900">
                    第 {idx + 1} 笔结算（{co.items.length} 条商品行）
                  </span>
                  {co.coupons.map((cid) => {
                    const c = couponMap.get(cid);
                    return (
                      <span
                        key={cid}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEF2F0] border border-[#E54D2E]/25 text-[#C83B1F] text-[11px] font-medium"
                      >
                        <Ticket className="w-3 h-3" />
                        {cid} {c ? `满${c.threshold}减${c.discount}` : ''}
                        {c?.mutex_group ? ` · ${c.mutex_group}` : ''}
                      </span>
                    );
                  })}
                  {co.applied_payment_promo && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-800 text-[11px] font-medium">
                      <CreditCard className="w-3 h-3" />
                      支付立减 {co.applied_payment_promo} (-{formatCurrency(co.payment_discount_cents)})
                    </span>
                  )}
                </div>

                <div className="text-sm font-bold text-slate-950 tabular-nums">
                  本单实付 {formatCurrency(co.total_cents)}
                </div>
              </div>

              {/* Store-level breakdowns */}
              <div className="p-3.5 space-y-2.5">
                {co.stores.map((sb) => {
                  const storeItems = co.items
                    .map((id) => itemMap.get(id))
                    .filter((it): it is NonNullable<typeof it> => Boolean(it && it.store === sb.store));
                  return (
                    <div
                      key={sb.store}
                      className="p-3 rounded-lg bg-white border border-slate-200/70 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <Package className="w-3.5 h-3.5 text-slate-400" />
                          <span className="text-xs font-semibold text-slate-800">店铺 {sb.store}</span>
                          {sb.applied_activities.map((aid) => {
                            const act = actMap.get(aid);
                            return (
                              <span
                                key={aid}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200/80 text-amber-900 text-[10px] font-medium"
                                title={act ? describeActivity(act) : aid}
                              >
                                <Tag className="w-2.5 h-2.5" />
                                {aid} {act ? describeActivity(act).slice(0, 14) : ''}
                              </span>
                            );
                          })}
                        </div>
                        <span className="text-xs font-mono font-semibold text-slate-800 tabular-nums">
                          店小计 {formatCurrency(sb.payable_cents)}
                        </span>
                      </div>

                      {/* Item chips */}
                      <div className="flex flex-wrap gap-1.5">
                        {storeItems.map((it) => (
                          <span
                            key={it.id}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] border ${
                              it.optional
                                ? 'bg-amber-50/70 border-amber-200 text-amber-950'
                                : 'bg-slate-50 border-slate-200/70 text-slate-700'
                            }`}
                          >
                            <span className="font-mono font-semibold text-slate-900">{it.id}</span>
                            <span>{it.name}</span>
                            <span className="font-mono text-slate-500 tabular-nums">
                              ¥{it.unit_price}×{it.qty}
                            </span>
                            {it.subsidy && (
                              <span className="px-1 rounded bg-purple-100 text-purple-800 text-[10px]">补贴</span>
                            )}
                            {it.optional && (
                              <span className="px-1 rounded bg-amber-200/80 text-amber-900 text-[10px]">凑单加购</span>
                            )}
                          </span>
                        ))}
                      </div>

                      {/* Store billing micro-ledger */}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 tabular-nums pt-1 border-t border-slate-100">
                        <span>非补贴原价 {formatCurrency(sb.gross_cents)}</span>
                        {sb.subsidy_cents > 0 && <span>补贴价 {formatCurrency(sb.subsidy_cents)}</span>}
                        {sb.activity_discount_cents > 0 && (
                          <span className="text-amber-700 font-medium">
                            活动减 -{formatCurrency(sb.activity_discount_cents)}
                          </span>
                        )}
                        {sb.coupon_discount_cents > 0 && (
                          <span className="text-[#E54D2E] font-medium">
                            店铺券 -{formatCurrency(sb.coupon_discount_cents)}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-0.5">
                          <Truck className="w-3 h-3" />
                          {sb.ship_cents === 0 ? '包邮 ¥0' : `运费 +${formatCurrency(sb.ship_cents)}`}
                        </span>
                      </div>
                    </div>
                  );
                })}

                {/* Cross-store & payment footer */}
                {(co.cross_discount_cents > 0 || co.payment_discount_cents > 0) && (
                  <div className="flex items-center justify-end gap-4 text-xs tabular-nums pt-1 px-1">
                    {co.cross_discount_cents > 0 && (
                      <span className="text-[#E54D2E] font-medium">
                        跨店满减 -{formatCurrency(co.cross_discount_cents)}
                      </span>
                    )}
                    {co.payment_discount_cents > 0 && (
                      <span className="text-blue-700 font-medium">
                        支付立减 -{formatCurrency(co.payment_discount_cents)}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
