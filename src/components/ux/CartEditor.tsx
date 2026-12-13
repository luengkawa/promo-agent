import React, { useState } from 'react';
import {
  Edit3,
  Minus,
  Plus,
  RotateCcw,
  ShoppingCart,
  SlidersHorizontal,
  Tag,
  Ticket,
  Trash2,
} from 'lucide-react';
import type { Activity, ActivityType, ItemV2, ProblemV2, StoreCoupon } from '../../types/promo';
import { describeActivity } from '../../engine/promoEngine';

interface CartEditorProps {
  problem: ProblemV2;
  isEdited: boolean;
  onChange: (next: ProblemV2) => void;
  onReset: () => void;
}

const ACTIVITY_TYPE_OPTIONS: Array<{ value: ActivityType; label: string }> = [
  { value: 'multi_discount', label: '满 k 件整类打折' },
  { value: 'nth_half', label: '第二件半价' },
  { value: 'buy_n_free_1', label: '买 N 免 1（未见规则）' },
  { value: 'nth_fixed', label: '每满 k 件低价特价（未见规则）' },
  { value: 'every_k_minus', label: '每满 k 件立减' },
  { value: 'bundle_cap', label: '每 k 件打包一口价' },
  { value: 'tier_discount', label: '两档阶梯折' },
];

export const CartEditor: React.FC<CartEditorProps> = ({ problem, isEdited, onChange, onReset }) => {
  const [tab, setTab] = useState<'items' | 'coupons' | 'rules'>('items');

  const stores = problem.stores.map((s) => s.store);
  const categories = [...new Set(problem.items.map((i) => i.category).concat(['服饰', '数码', '美妆', '家居', '凑单日用']))];

  const updateItem = (idx: number, patch: Partial<ItemV2>) => {
    const items = problem.items.map((it, i) => (i === idx ? { ...it, ...patch } : it));
    onChange({ ...problem, items });
  };

  const removeItem = (idx: number) => {
    if (problem.items.length <= 1) return;
    const nextItems = problem.items.filter((_, i) => i !== idx);
    if (!nextItems.some((i) => !i.optional)) return; // must keep at least 1 required item
    onChange({ ...problem, items: nextItems });
  };

  const addItem = () => {
    if (problem.items.length >= 16) return;
    let n = problem.items.length + 1;
    const ids = new Set(problem.items.map((i) => i.id));
    while (ids.has(`I${n}`)) n++;
    const newItem: ItemV2 = {
      id: `I${n}`,
      name: `新增商品 #${n}`,
      store: stores[0] || 'S1',
      category: categories[0] || '服饰',
      unit_price: 99,
      qty: 1,
      subsidy: false,
      optional: false,
    };
    onChange({ ...problem, items: [...problem.items, newItem] });
  };

  const updateCoupon = (idx: number, patch: Partial<StoreCoupon>) => {
    const coupons = problem.coupons.map((c, i) => (i === idx ? { ...c, ...patch } : c));
    onChange({ ...problem, coupons });
  };

  const addCoupon = () => {
    if (problem.coupons.length >= 14) return;
    let n = problem.coupons.length + 1;
    const ids = new Set(problem.coupons.map((c) => c.id));
    while (ids.has(`C${n}`)) n++;
    const newCoupon: StoreCoupon = {
      id: `C${n}`,
      store: stores[0] || 'S1',
      threshold: 200,
      discount: 30,
      mutex_group: null,
    };
    onChange({ ...problem, coupons: [...problem.coupons, newCoupon] });
  };

  const removeCoupon = (idx: number) => {
    onChange({ ...problem, coupons: problem.coupons.filter((_, i) => i !== idx) });
  };

  const updateActivity = (idx: number, patch: Partial<Activity>) => {
    const activities = problem.activities.map((a, i) => (i === idx ? { ...a, ...patch } : a));
    onChange({ ...problem, activities });
  };

  const addActivity = () => {
    let n = problem.activities.length + 1;
    const ids = new Set(problem.activities.map((a) => a.id));
    while (ids.has(`A${n}`)) n++;
    const newAct: Activity = {
      id: `A${n}`,
      type: 'buy_n_free_1',
      store: stores[0] || 'S1',
      category: categories[0] || '服饰',
      n: 2,
      k: 2,
      amount: 39,
      rate: '0.85',
    };
    onChange({ ...problem, activities: [...problem.activities, newAct] });
  };

  const removeActivity = (idx: number) => {
    onChange({ ...problem, activities: problem.activities.filter((_, i) => i !== idx) });
  };

  return (
    <div className="card-elevated rounded-2xl overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-slate-900/[0.06] flex items-center justify-between gap-2 flex-wrap bg-white">
        <div className="flex items-center gap-2">
          <Edit3 className="w-4 h-4 text-emerald-600" />
          <h3 className="text-sm font-semibold text-slate-900">结构化识别与参数编辑</h3>
          <span className="text-[11px] text-slate-500 hidden sm:inline">任意改动即触发 CPU 毫秒级重算</span>
        </div>
        {isEdited && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-[#E54D2E] bg-[#FEF2F0] hover:bg-[#FDE4DF] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>恢复原案例回放</span>
          </button>
        )}
      </div>

      {/* Sub-tabs */}
      <div className="px-4 pt-3 pb-2 bg-[#FAFAF8] border-b border-slate-900/[0.05] flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setTab('items')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
            tab === 'items'
              ? 'bg-slate-900 text-white shadow-2xs'
              : 'text-slate-600 hover:bg-slate-200/60'
          }`}
        >
          <ShoppingCart className="w-3.5 h-3.5" />
          <span>商品 ({problem.items.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('coupons')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
            tab === 'coupons'
              ? 'bg-slate-900 text-white shadow-2xs'
              : 'text-slate-600 hover:bg-slate-200/60'
          }`}
        >
          <Ticket className="w-3.5 h-3.5" />
          <span>优惠券 ({problem.coupons.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('rules')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
            tab === 'rules'
              ? 'bg-slate-900 text-white shadow-2xs'
              : 'text-slate-600 hover:bg-slate-200/60'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>活动与满减 ({problem.activities.length})</span>
        </button>
      </div>

      {/* Body */}
      <div className="p-4 max-h-[540px] overflow-y-auto space-y-2.5 bg-white">
        {tab === 'items' && (
          <>
            {problem.items.map((it, idx) => (
              <div
                key={it.id}
                className={`p-3 rounded-xl border transition-colors ${
                  it.optional
                    ? 'border-amber-200/90 bg-amber-50/40'
                    : 'border-slate-200/80 bg-[#FAFAF8] hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0 flex-wrap">
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white text-[10px] font-mono font-semibold">
                      {it.id}
                    </span>
                    <input
                      type="text"
                      value={it.name}
                      onChange={(e) => updateItem(idx, { name: e.target.value })}
                      className="text-xs font-semibold text-slate-900 bg-transparent border-b border-transparent focus:border-slate-400 focus:outline-none w-32 sm:w-40"
                    />
                    <select
                      value={it.store}
                      onChange={(e) => updateItem(idx, { store: e.target.value })}
                      className="text-[11px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-700"
                    >
                      {stores.map((s) => (
                        <option key={s} value={s}>
                          店铺 {s}
                        </option>
                      ))}
                    </select>
                    <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                      {it.category}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => removeItem(idx)}
                    disabled={problem.items.length <= 1}
                    className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                    title="移除该商品"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1 text-xs text-slate-600">
                      <span>单价 ¥</span>
                      <input
                        type="number"
                        min={1}
                        max={99999}
                        value={it.unit_price}
                        onChange={(e) => {
                          const v = Math.max(1, Math.min(99999, Math.round(Number(e.target.value) || 1)));
                          updateItem(idx, { unit_price: v });
                        }}
                        className="w-20 px-2 py-1 text-xs font-mono font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg tabular-nums"
                      />
                    </label>

                    <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden">
                      <button
                        type="button"
                        onClick={() => updateItem(idx, { qty: Math.max(1, it.qty - 1) })}
                        className="px-2 py-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                        aria-label="减少数量"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="px-2.5 text-xs font-mono font-semibold tabular-nums text-slate-900">
                        {it.qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateItem(idx, { qty: Math.min(20, it.qty + 1) })}
                        className="px-2 py-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                        aria-label="增加数量"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateItem(idx, { subsidy: !it.subsidy })}
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
                        it.subsidy
                          ? 'bg-purple-50 border-purple-200 text-purple-800'
                          : 'bg-white border-slate-200 text-slate-500 hover:text-slate-700'
                      }`}
                      title="补贴价商品不参与活动/店铺券/跨店满减，仅计入包邮门槛"
                    >
                      {it.subsidy ? '✓ 补贴价' : '补贴价'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!it.optional && problem.items.filter((x) => !x.optional).length <= 1) return;
                        updateItem(idx, { optional: !it.optional });
                      }}
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
                        it.optional
                          ? 'bg-amber-100 border-amber-300 text-amber-900'
                          : 'bg-white border-slate-200 text-slate-500 hover:text-slate-700'
                      }`}
                      title="标记为可选凑单品后，精确求解器自动决策买或不买以最低实付"
                    >
                      {it.optional ? '★ 可选凑单' : '设为可选'}
                    </button>
                  </div>
                </div>
              </div>
            ))}

            <button
              type="button"
              onClick={addItem}
              disabled={problem.items.length >= 16}
              className="w-full py-2 rounded-xl border border-dashed border-slate-300 text-xs font-medium text-slate-600 hover:border-slate-500 hover:text-slate-900 hover:bg-slate-50 transition-colors disabled:opacity-40 cursor-pointer"
            >
              + 添加商品行（支持最多 16 行毫秒级精确求解）
            </button>
          </>
        )}

        {tab === 'coupons' && (
          <>
            {problem.coupons.length === 0 && (
              <p className="text-xs text-slate-500 text-center py-6">当前购物车暂无店铺优惠券</p>
            )}
            {problem.coupons.map((c, idx) => (
              <div
                key={c.id}
                className="p-3 rounded-xl border border-slate-200/80 bg-[#FAFAF8] flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-[#FEF2F0] text-[#E54D2E] text-xs font-mono font-semibold">
                      {c.id}
                    </span>
                    <select
                      value={c.store}
                      onChange={(e) => updateCoupon(idx, { store: e.target.value })}
                      className="text-xs px-2 py-0.5 rounded bg-white border border-slate-200"
                    >
                      {stores.map((s) => (
                        <option key={s} value={s}>
                          限店铺 {s}
                        </option>
                      ))}
                    </select>
                    <select
                      value={c.mutex_group || ''}
                      onChange={(e) => updateCoupon(idx, { mutex_group: e.target.value || null })}
                      className={`text-[11px] px-2 py-0.5 rounded border font-medium ${
                        c.mutex_group
                          ? 'bg-red-50 border-red-200 text-red-700'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      <option value="">无互斥（可叠加）</option>
                      <option value="M1">互斥组 M1</option>
                      <option value="M2">互斥组 M2</option>
                      <option value="M3">互斥组 M3</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeCoupon(idx)}
                    className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-3 flex-wrap text-xs">
                  <label className="inline-flex items-center gap-1.5 text-slate-600">
                    <span>满</span>
                    <input
                      type="number"
                      min={1}
                      value={c.threshold}
                      onChange={(e) =>
                        updateCoupon(idx, { threshold: Math.max(1, Math.round(Number(e.target.value) || 1)) })
                      }
                      className="w-20 px-2 py-1 font-mono font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg tabular-nums"
                    />
                    <span>元</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-slate-600">
                    <span>立减 ¥</span>
                    <input
                      type="number"
                      min={1}
                      value={c.discount}
                      onChange={(e) =>
                        updateCoupon(idx, { discount: Math.max(1, Math.round(Number(e.target.value) || 1)) })
                      }
                      className="w-20 px-2 py-1 font-mono font-semibold text-[#E54D2E] bg-white border border-slate-200 rounded-lg tabular-nums"
                    />
                  </label>
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={addCoupon}
              className="w-full py-2 rounded-xl border border-dashed border-slate-300 text-xs font-medium text-slate-600 hover:border-slate-500 hover:text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              + 新增店铺优惠券
            </button>
          </>
        )}

        {tab === 'rules' && (
          <div className="space-y-4">
            {/* Max checkouts & cross store */}
            <div className="p-3.5 rounded-xl bg-[#FAFAF8] border border-slate-200/80 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800">拆单上限与跨店满减</span>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                  <span>最多拆</span>
                  <select
                    value={problem.max_checkouts}
                    onChange={(e) => onChange({ ...problem, max_checkouts: Number(e.target.value) })}
                    className="px-2 py-0.5 bg-white border border-slate-200 rounded-md font-semibold text-slate-900"
                  >
                    <option value={1}>1 单</option>
                    <option value={2}>2 单</option>
                    <option value={3}>3 单</option>
                  </select>
                </label>
              </div>

              <div className="flex items-center gap-2.5 flex-wrap text-xs">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(problem.cross_store)}
                    onChange={(e) =>
                      onChange({
                        ...problem,
                        cross_store: e.target.checked ? { every: 300, discount: 40, max_times: 1 } : null,
                      })
                    }
                  />
                  <span className="font-medium text-slate-700">开启跨店每满减</span>
                </label>

                {problem.cross_store && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <span>每满</span>
                    <input
                      type="number"
                      min={1}
                      value={problem.cross_store.every}
                      onChange={(e) =>
                        onChange({
                          ...problem,
                          cross_store: {
                            ...problem.cross_store!,
                            every: Math.max(1, Math.round(Number(e.target.value) || 1)),
                          },
                        })
                      }
                      className="w-16 px-2 py-1 font-mono bg-white border border-slate-200 rounded-lg"
                    />
                    <span>减</span>
                    <input
                      type="number"
                      min={1}
                      value={problem.cross_store.discount}
                      onChange={(e) =>
                        onChange({
                          ...problem,
                          cross_store: {
                            ...problem.cross_store!,
                            discount: Math.max(1, Math.round(Number(e.target.value) || 1)),
                          },
                        })
                      }
                      className="w-16 px-2 py-1 font-mono bg-white border border-slate-200 rounded-lg text-[#E54D2E] font-semibold"
                    />
                    <select
                      value={problem.cross_store.max_times ?? 'unlimited'}
                      onChange={(e) =>
                        onChange({
                          ...problem,
                          cross_store: {
                            ...problem.cross_store!,
                            max_times: e.target.value === 'unlimited' ? null : Number(e.target.value),
                          },
                        })
                      }
                      className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-[11px]"
                    >
                      <option value="unlimited">不封顶</option>
                      <option value={1}>每单限 1 次</option>
                      <option value={2}>每单限 2 次</option>
                    </select>
                  </div>
                )}
              </div>
            </div>

            {/* Store shipping rules */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700">店铺包邮与运费门槛</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {problem.stores.map((st, idx) => (
                  <div
                    key={st.store}
                    className="p-2.5 rounded-xl bg-[#FAFAF8] border border-slate-200/80 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-semibold text-slate-800">店铺 {st.store}</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-500">满</span>
                      <input
                        type="number"
                        min={0}
                        value={st.free_threshold}
                        onChange={(e) => {
                          const storesNext = problem.stores.map((x, i) =>
                            i === idx ? { ...x, free_threshold: Math.max(0, Math.round(Number(e.target.value) || 0)) } : x
                          );
                          onChange({ ...problem, stores: storesNext });
                        }}
                        className="w-14 px-1.5 py-0.5 font-mono bg-white border border-slate-200 rounded"
                      />
                      <span className="text-slate-500">免 / 运</span>
                      <input
                        type="number"
                        min={0}
                        value={st.ship_fee}
                        onChange={(e) => {
                          const storesNext = problem.stores.map((x, i) =>
                            i === idx ? { ...x, ship_fee: Math.max(0, Math.round(Number(e.target.value) || 0)) } : x
                          );
                          onChange({ ...problem, stores: storesNext });
                        }}
                        className="w-12 px-1.5 py-0.5 font-mono bg-white border border-slate-200 rounded"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Piece-based activities */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">件数类促销活动（同店同品类自动取最优）</span>
                <button
                  type="button"
                  onClick={addActivity}
                  className="text-[11px] font-medium text-blue-600 hover:text-blue-800 cursor-pointer"
                >
                  + 新增活动
                </button>
              </div>
              {problem.activities.length === 0 && (
                <p className="text-xs text-slate-400">暂无件数类活动</p>
              )}
              {problem.activities.map((a, idx) => (
                <div
                  key={a.id}
                  className="p-3 rounded-xl bg-[#FAFAF8] border border-slate-200/80 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-mono font-semibold text-[11px]">
                        <Tag className="w-3 h-3" /> {a.id}
                      </span>
                      <select
                        value={a.store}
                        onChange={(e) => updateActivity(idx, { store: e.target.value })}
                        className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[11px]"
                      >
                        {stores.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                      <select
                        value={a.category}
                        onChange={(e) => updateActivity(idx, { category: e.target.value })}
                        className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[11px]"
                      >
                        {categories.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                      <select
                        value={a.type}
                        onChange={(e) => {
                          const nt = e.target.value as ActivityType;
                          updateActivity(idx, {
                            type: nt,
                            k: a.k || 2,
                            n: a.n || 2,
                            rate: a.rate || '0.85',
                            rate2: a.rate2 || '0.75',
                            amount: a.amount || 39,
                          });
                        }}
                        className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[11px] font-medium"
                      >
                        {ACTIVITY_TYPE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeActivity(idx)}
                      className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[11px] text-slate-500">{describeActivity(a)}</span>
                    <div className="flex items-center gap-2">
                      {(a.type === 'multi_discount' ||
                        a.type === 'every_k_minus' ||
                        a.type === 'bundle_cap' ||
                        a.type === 'nth_fixed' ||
                        a.type === 'tier_discount') && (
                        <label className="inline-flex items-center gap-1 text-[11px]">
                          <span>k=</span>
                          <input
                            type="number"
                            min={2}
                            max={10}
                            value={a.k || 2}
                            onChange={(e) =>
                              updateActivity(idx, { k: Math.max(2, Math.round(Number(e.target.value) || 2)) })
                            }
                            className="w-12 px-1.5 py-0.5 font-mono bg-white border border-slate-200 rounded"
                          />
                        </label>
                      )}
                      {(a.type === 'buy_n_free_1' || a.type === 'tier_discount') && (
                        <label className="inline-flex items-center gap-1 text-[11px]">
                          <span>n=</span>
                          <input
                            type="number"
                            min={2}
                            max={10}
                            value={a.n || 2}
                            onChange={(e) =>
                              updateActivity(idx, { n: Math.max(2, Math.round(Number(e.target.value) || 2)) })
                            }
                            className="w-12 px-1.5 py-0.5 font-mono bg-white border border-slate-200 rounded"
                          />
                        </label>
                      )}
                      {(a.type === 'multi_discount' || a.type === 'tier_discount') && (
                        <label className="inline-flex items-center gap-1 text-[11px]">
                          <span>折扣=</span>
                          <input
                            type="text"
                            value={a.rate || '0.85'}
                            onChange={(e) => updateActivity(idx, { rate: e.target.value })}
                            className="w-14 px-1.5 py-0.5 font-mono bg-white border border-slate-200 rounded"
                          />
                        </label>
                      )}
                      {(a.type === 'every_k_minus' || a.type === 'bundle_cap' || a.type === 'nth_fixed') && (
                        <label className="inline-flex items-center gap-1 text-[11px]">
                          <span>金额 ¥</span>
                          <input
                            type="number"
                            min={1}
                            value={a.amount || 30}
                            onChange={(e) =>
                              updateActivity(idx, { amount: Math.max(1, Math.round(Number(e.target.value) || 1)) })
                            }
                            className="w-14 px-1.5 py-0.5 font-mono bg-white border border-slate-200 rounded"
                          />
                        </label>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Payment promos read/display */}
            {problem.payment_promos && problem.payment_promos.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-700">支付立减规则（结算层自动生效）</div>
                {problem.payment_promos.map((pp) => (
                  <div
                    key={pp.id}
                    className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-200/80 text-xs text-blue-900 flex items-center justify-between"
                  >
                    <span>
                      <strong className="font-mono">{pp.id}</strong>：满 ¥{pp.threshold} 减 ¥{pp.discount}（
                      {pp.base_stage === 'before_cross' ? '按跨店满减前判定' : '按跨店满减后判定'}）
                    </span>
                    {pp.mutex_coupon_groups && pp.mutex_coupon_groups.length > 0 && (
                      <span className="px-2 py-0.5 rounded bg-white text-red-700 text-[10px] font-medium border border-red-200">
                        与券组 {pp.mutex_coupon_groups.join('/')} 互斥
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
