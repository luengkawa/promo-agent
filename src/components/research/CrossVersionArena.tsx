import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns,
  Search,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type {
  BenchmarkProblem,
  ProblemTrace,
  RegisteredVersion,
  VersionPack,
} from '../../types/promo';
import { formatCurrency } from '../../engine/promoEngine';
import { loadProblemTrace } from '../../services/dataPackService';
import { evaluationLabel, submittedQuoteCents } from '../../services/evaluationDisplay';

interface CrossVersionArenaProps {
  problems: BenchmarkProblem[];
  versions: RegisteredVersion[];
  versionPacks: Record<string, VersionPack>;
  ensureVersionLoaded: (versionId: string) => Promise<void>;
  rescuedIds: string[];
  onOpenInUxMode: (problemId: string) => void;
}

const DEFAULT_COMPARE_IDS = ['mm_v1_grpo', 'mm_v23_bon6', 'mm_v25_r3', 'text_9b_abon4'];

export const CrossVersionArena: React.FC<CrossVersionArenaProps> = ({
  problems,
  versions,
  versionPacks,
  ensureVersionLoaded,
  rescuedIds,
  onOpenInUxMode,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const avail = new Set(versions.map((v) => v.id));
    const init = DEFAULT_COMPARE_IDS.filter((id) => avail.has(id));
    return init.length >= 2 ? init : versions.slice(0, 3).map((v) => v.id);
  });

  const [presetFilter, setPresetFilter] = useState<
    'all' | 'v25_rescued' | 'unseen' | 'disagree' | 'opt' | 'large' | 'pay' | 'v25_errors'
  >('v25_rescued');
  const [searchText, setSearchText] = useState('');
  const [currentIdx, setCurrentIdx] = useState(0);
  const [traces, setTraces] = useState<{
    problemId: string;
    byVersion: Record<string, ProblemTrace | null>;
  } | null>(null);
  const [expandedTraceVer, setExpandedTraceVer] = useState<Record<string, boolean>>({});

  const rescuedSet = useMemo(() => new Set(rescuedIds), [rescuedIds]);

  // Load selected version packs on demand
  useEffect(() => {
    selectedIds.forEach((id) => {
      ensureVersionLoaded(id);
    });
  }, [selectedIds, ensureVersionLoaded]);

  const filteredProblems = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return problems.filter((p) => {
      if (q && !p.problem_id.toLowerCase().includes(q) && !p.split.toLowerCase().includes(q)) {
        return false;
      }
      if (presetFilter === 'v25_rescued') return rescuedSet.has(p.problem_id);
      if (presetFilter === 'unseen') return p.is_unseen_rule;
      if (presetFilter === 'opt') return p.split === 'HELDOUT_B_OPT';
      if (presetFilter === 'large') return p.split === 'HELDOUT_B_LARGE';
      if (presetFilter === 'pay') return p.split.startsWith('PAY_');
      if (presetFilter === 'v25_errors') {
        const rec = versionPacks.mm_v25_r3?.records[p.problem_id];
        return rec ? !rec.strict_opt : false;
      }
      if (presetFilter === 'disagree') {
        const vals = selectedIds
          .map((vid) => versionPacks[vid]?.records[p.problem_id]?.strict_opt)
          .filter((x): x is boolean => typeof x === 'boolean');
        return vals.length >= 2 && new Set(vals).size > 1;
      }
      return true;
    });
  }, [problems, presetFilter, searchText, rescuedSet, versionPacks, selectedIds]);

  const safeIdx = filteredProblems.length > 0 ? Math.min(currentIdx, filteredProblems.length - 1) : 0;
  const activeProblem = filteredProblems[safeIdx];

  // Fetch lazy traces when active problem or selected versions change
  useEffect(() => {
    if (!activeProblem) return;
    let cancelled = false;
    Promise.all(
      selectedIds.map(async (vid) => {
        const tr = await loadProblemTrace(activeProblem.split, activeProblem.problem_id, vid);
        return [vid, tr] as const;
      })
    ).then((pairs) => {
      if (cancelled) return;
      const map: Record<string, ProblemTrace | null> = {};
      for (const [vid, tr] of pairs) map[vid] = tr;
      setTraces({ problemId: activeProblem.problem_id, byVersion: map });
    });
    return () => {
      cancelled = true;
    };
  }, [activeProblem?.problem_id, activeProblem?.split, selectedIds]);

  const toggleVersion = (vid: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(vid)) {
        return prev.length <= 2 ? prev : prev.filter((x) => x !== vid);
      }
      if (prev.length >= 4) return [...prev.slice(1), vid];
      return [...prev, vid];
    });
  };

  const versionMap = useMemo(() => new Map(versions.map((v) => [v.id, v])), [versions]);

  return (
    <div className="space-y-5">
      {/* Control Bar */}
      <div className="card-elevated rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Columns className="w-4 h-4 text-[#E54D2E]" />
              <span>同题多版本对比实验室（覆盖全部 284 题 · 纯文本 × 多模态跨代横向对比）</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              任意选择 2–4 个已注册模型版本（含热插拔导入版本），逐题比对最优命中、实付价差、工具调用与真实轨迹
            </p>
          </div>
          {activeProblem && (
            <button
              type="button"
              onClick={() => onOpenInUxMode(activeProblem.problem_id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E54D2E] text-white text-xs font-medium hover:bg-[#D13F21] transition-colors cursor-pointer self-start"
            >
              <span>在用户体验模式中打开并编辑试算</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Model Selector Pills */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-slate-500">选择对比列（已选 {selectedIds.length} / 4）：</div>
          <div className="flex flex-wrap gap-1.5">
            {versions.map((v) => {
              const active = selectedIds.includes(v.id);
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => toggleVersion(v.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-all cursor-pointer tabular-nums ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      v.track === 'multimodal' ? 'bg-[#E54D2E]' : 'bg-blue-500'
                    }`}
                  />
                  <span>{v.short_name}</span>
                  <span className={active ? 'text-slate-300 text-[10px]' : 'text-slate-400 text-[10px]'}>
                    {(v.summary.strict_opt * 100).toFixed(1)}%
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Filters + Problem Pager */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'v25_rescued', label: `v2.5 救回 (${rescuedIds.length})` },
              { id: 'disagree', label: '版本胜负分歧题' },
              { id: 'unseen', label: '未见规则 (87)' },
              { id: 'opt', label: '可选凑单 (20)' },
              { id: 'large', label: '超大车 (20)' },
              { id: 'pay', label: '支付立减 (24)' },
              { id: 'v25_errors', label: 'v2.5 剩余 9 错题' },
              { id: 'all', label: '全集 (284)' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setPresetFilter(f.id as any);
                  setCurrentIdx(0);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  presetFilter === f.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => {
                  setSearchText(e.target.value);
                  setCurrentIdx(0);
                }}
                placeholder="搜题号..."
                className="w-36 pl-7 pr-2 py-1 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            <div className="inline-flex items-center gap-1 bg-slate-100 rounded-lg p-0.5 text-xs tabular-nums">
              <button
                type="button"
                disabled={safeIdx <= 0}
                onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                className="p-1 rounded hover:bg-white disabled:opacity-35 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 font-mono font-medium text-slate-700">
                {filteredProblems.length > 0 ? `${safeIdx + 1} / ${filteredProblems.length}` : '0 / 0'}
              </span>
              <button
                type="button"
                disabled={safeIdx >= filteredProblems.length - 1}
                onClick={() => setCurrentIdx((i) => Math.min(filteredProblems.length - 1, i + 1))}
                className="p-1 rounded hover:bg-white disabled:opacity-35 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Active Problem Summary + Side-by-Side Columns */}
      {!activeProblem ? (
        <div className="card-elevated rounded-2xl p-8 text-center text-sm text-slate-500">
          当前筛选条件下暂无匹配题目，请切换筛选条件或清空搜索词。
        </div>
      ) : (
        <>
          {/* Problem Ground Truth Brief */}
          <div className="card-elevated rounded-2xl p-4 flex flex-col md:flex-row gap-4 items-start">
            <div className="w-full md:w-44 shrink-0 rounded-xl overflow-hidden border border-slate-200 bg-white max-h-48">
              <img
                src={activeProblem.image_url}
                alt={activeProblem.problem_id}
                className="w-full h-auto object-cover object-top"
                loading="lazy"
              />
            </div>
            <div className="flex-1 min-w-0 space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-sm font-bold text-slate-950">{activeProblem.problem_id}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                    activeProblem.is_unseen_rule
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {activeProblem.split}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-mono">
                  {activeProblem.combo_signature}
                </span>
                {rescuedSet.has(activeProblem.problem_id) && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEF2F0] text-[#E54D2E] text-[11px] font-semibold">
                    <Sparkles className="w-3 h-3" /> v2.5 冻结修复救回
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs tabular-nums">
                <div className="p-2 rounded-lg bg-[#FAFAF8] border border-slate-200/70">
                  <div className="text-[10px] text-slate-500">精确全局最优实付</div>
                  <div className="font-bold text-slate-950 font-mono">
                    {formatCurrency(activeProblem.ground_truth.optimal_total_cents)}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-[#FAFAF8] border border-slate-200/70">
                  <div className="text-[10px] text-slate-500">合买 1 单最优</div>
                  <div className="font-semibold text-slate-700 font-mono">
                    {formatCurrency(activeProblem.ground_truth.single_checkout_total_cents)}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-[#FAFAF8] border border-slate-200/70">
                  <div className="text-[10px] text-slate-500">最优拆单省</div>
                  <div className="font-semibold text-emerald-700 font-mono">
                    {formatCurrency(activeProblem.ground_truth.split_saving_cents)}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-[#FAFAF8] border border-slate-200/70">
                  <div className="text-[10px] text-slate-500">规模</div>
                  <div className="font-semibold text-slate-800">
                    {activeProblem.problem.items.length} 商品 · {activeProblem.problem.coupons.length} 券 ·{' '}
                    {activeProblem.ground_truth.optimal_num_checkouts} 单
                  </div>
                </div>
              </div>

              <div className="text-[11px] text-slate-500 font-mono truncate">
                标准最优拆单：
                {activeProblem.ground_truth.optimal_checkouts
                  .map((co, i) => `单${i + 1}[${co.items.join(',')}${co.coupons.length ? ` | ${co.coupons.join(',')}` : ''}]`)
                  .join(' + ')}
              </div>
            </div>
          </div>

          {/* Side-by-Side Model Columns */}
          <div
            className={`grid grid-cols-1 gap-4 ${
              selectedIds.length === 2
                ? 'md:grid-cols-2'
                : selectedIds.length === 3
                  ? 'md:grid-cols-3'
                  : 'md:grid-cols-2 xl:grid-cols-4'
            }`}
          >
            {selectedIds.map((vid) => {
              const ver = versionMap.get(vid);
              const rec = versionPacks[vid]?.records[activeProblem.problem_id];
              const trace = traces?.problemId === activeProblem.problem_id ? traces.byVersion[vid] : null;
              const quoteCents = submittedQuoteCents(trace);
              const traceOpen = Boolean(expandedTraceVer[vid]);

              return (
                <div
                  key={vid}
                  className={`card-elevated rounded-2xl p-4 flex flex-col justify-between space-y-3 border-t-4 ${
                    rec?.strict_opt
                      ? 'border-t-emerald-500'
                      : rec?.legal_ok
                        ? 'border-t-amber-500'
                        : 'border-t-red-500'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">{ver?.short_name || vid}</div>
                        <div className="text-[10px] text-slate-500 truncate">{ver?.track === 'text' ? '纯文本赛道' : '多模态赛道'}</div>
                      </div>
                      {rec ? (
                        rec.strict_opt ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-semibold">
                            <CheckCircle2 className="w-3 h-3 shrink-0" /> {evaluationLabel(rec)}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200 text-[11px] font-semibold">
                            <XCircle className="w-3 h-3 shrink-0" /> {evaluationLabel(rec)}
                          </span>
                        )
                      ) : (
                        <span className="text-[11px] text-slate-400">加载中...</span>
                      )}
                    </div>

                    {rec && (
                      <>
                        {/* Cost & Delta */}
                        <div className="p-2.5 rounded-xl bg-[#FAFAF8] border border-slate-200/70 space-y-1 text-xs tabular-nums">
                          <div className="flex items-center justify-between">
                            <span className="text-slate-600">模型自算金额</span>
                            <span className="font-mono text-slate-900">
                              {rec.py_self_cents != null ? formatCurrency(rec.py_self_cents) : '—'}
                            </span>
                          </div>
                          {quoteCents != null && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-600">{rec.v25_repair?.accepted ? '修复前提交报价' : '模型提交报价'}</span>
                              <span className="font-mono text-slate-900">{formatCurrency(quoteCents)}</span>
                            </div>
                          )}
                          <div className="flex items-center justify-between">
                            <span className="text-slate-600">方案核算实付</span>
                            <span className="font-mono font-bold text-slate-950">
                              {rec.engine_total_cents != null ? formatCurrency(rec.engine_total_cents) : '—'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-slate-600">该题最低实付</span>
                            <span className="font-mono text-slate-900">{formatCurrency(activeProblem.ground_truth.optimal_total_cents)}</span>
                          </div>
                          {!rec.strict_opt && rec.legal_ok && rec.delta_cents === 0 && quoteCents != null &&
                            rec.engine_total_cents != null && quoteCents !== rec.engine_total_cents && (
                              <p className="text-amber-900 pt-1">
                                方案达到最低实付，提交报价与核算相差 {formatCurrency(Math.abs(quoteCents - rec.engine_total_cents))}。
                              </p>
                            )}
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500">相对最优价差</span>
                            <span
                              className={`font-mono font-semibold ${
                                rec.delta_cents === 0
                                  ? 'text-emerald-700'
                                  : rec.delta_cents != null
                                    ? 'text-amber-700'
                                    : 'text-red-600'
                              }`}
                            >
                              {rec.delta_cents === 0
                                ? '¥0.00'
                                : rec.delta_cents != null
                                  ? `${rec.delta_cents > 0 ? '+' : ''}${formatCurrency(rec.delta_cents)}`
                                  : '—'}
                            </span>
                          </div>
                        </div>

                        {/* Micro badges */}
                        <div className="flex flex-wrap gap-1 text-[10px] tabular-nums">
                          <span
                            className={`px-1.5 py-0.5 rounded font-medium ${
                              rec.mc_strict ? 'bg-blue-50 text-blue-800' : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            自算一致：{rec.mc_strict ? '通过' : '未通过'}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                            采样 {rec.attempts_used} 次
                          </span>
                          {rec.assistant_tokens > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                              {rec.assistant_tokens} tok
                            </span>
                          )}
                          {rec.perc_weighted != null && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                              感知 {(rec.perc_weighted * 100).toFixed(1)}%
                            </span>
                          )}
                          {rec.v25_repair?.accepted && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold">
                              v2.5 救回
                            </span>
                          )}
                        </div>

                        {/* Predicted checkouts */}
                        {rec.pred_checkouts && rec.pred_checkouts.length > 0 && (
                          <div className="text-[11px] font-mono text-slate-600 bg-slate-50 p-2 rounded-lg border border-slate-200/60 space-y-1">
                            {rec.pred_checkouts.map((co, i) => (
                              <div key={i} className="truncate" title={JSON.stringify(co)}>
                                单{i + 1}: [{co.items.join(',')}]
                                {co.coupons?.length ? ` (${co.coupons.join(',')})` : ''}
                              </div>
                            ))}
                          </div>
                        )}

                        {/* v2.5 synthesized function preview */}
                        {trace?.v25_programs && (
                          <div className="rounded-lg bg-slate-900 text-slate-200 p-2 text-[10px] font-mono overflow-x-auto">
                            <div className="text-amber-300 mb-1">v2.5 合成规则函数：</div>
                            {Object.entries(trace.v25_programs)
                              .slice(0, 1)
                              .map(([aid, prog]) => (
                                <pre key={aid} className="whitespace-pre-wrap leading-relaxed">
                                  # {aid}: {prog.desc}
                                  {'\n'}
                                  {prog.code.slice(0, 320)}
                                </pre>
                              ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* Expandable Trace Snippet */}
                  {trace && trace.steps.length > 0 && (
                    <div className="pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => setExpandedTraceVer((prev) => ({ ...prev, [vid]: !prev[vid] }))}
                        className="text-[11px] font-medium text-blue-600 hover:text-blue-800 cursor-pointer"
                      >
                        {traceOpen ? '收起轨迹摘要' : `展开轨迹摘要 (${trace.steps.length} 轮)`}
                      </button>
                      {traceOpen && (
                        <div className="mt-2 space-y-1.5 max-h-52 overflow-y-auto text-[11px]">
                          {trace.steps.map((st) => (
                            <div
                              key={st.idx}
                              className={`p-2 rounded-lg border ${
                                st.is_error
                                  ? 'bg-amber-50 border-amber-200 text-amber-950'
                                  : 'bg-slate-50 border-slate-200/70 text-slate-700'
                              }`}
                            >
                              <div className="font-mono font-semibold text-[10px] text-slate-500">
                                Turn {st.idx + 1} · {st.role === 'tool' ? (st.is_error ? '工具报错' : '工具返回') : st.tool_name || '思考/交卷'}
                              </div>
                              <div className="mt-0.5 line-clamp-4 whitespace-pre-wrap">
                                {st.think || st.output || st.answer || st.tool_input}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
