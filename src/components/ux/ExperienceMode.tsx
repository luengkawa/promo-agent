import React, { useEffect, useMemo, useState } from 'react';
import {
  FileText,
  Image as ImageIcon,
  Plus,
  Radio,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  BenchmarkProblem,
  FeaturedCase,
  ItemV2,
  ProblemTrace,
  ProblemV2,
  ProvenanceMode,
  RegisteredVersion,
  VersionPack,
} from '../../types/promo';
import { solveExactV2 } from '../../engine/exactSolver';
import { analyzeCoudanSuggestions } from '../../engine/coudanAdvisor';
import { loadProblemTrace } from '../../services/dataPackService';
import { invokeLiveInference, type LiveInferenceConfig } from '../../services/liveInferenceAdapter';
import { ScreenshotViewer } from './ScreenshotViewer';
import { CartEditor } from './CartEditor';
import { DecisionReport } from './DecisionReport';
import { CoudanPanel } from './CoudanPanel';
import { VerificationTrace } from './VerificationTrace';

interface ExperienceModeProps {
  problems: BenchmarkProblem[];
  featuredCases: FeaturedCase[];
  activeTextVersion?: RegisteredVersion;
  activeMmVersion?: RegisteredVersion;
  versionPacks: Record<string, VersionPack>;
  ensureVersionLoaded: (versionId: string) => Promise<void>;
  liveConfig: LiveInferenceConfig;
  onOpenResearch: () => void;
  externalJumpProblemId?: string | null;
  onConsumeExternalJump?: () => void;
}

const CUSTOM_SANDBOX_PROBLEM: ProblemV2 = {
  problem_id: 'CUSTOM_DEMO_01',
  max_checkouts: 3,
  items: [
    { id: 'I1', name: '轻量羽绒服', store: 'S1', category: '服饰', unit_price: 269, qty: 1, subsidy: false },
    { id: 'I2', name: '美利奴针织衫', store: 'S1', category: '服饰', unit_price: 149, qty: 2, subsidy: false },
    { id: 'I3', name: '蓝牙降噪耳机', store: 'S2', category: '数码', unit_price: 299, qty: 1, subsidy: false },
    { id: 'I4', name: '快充氮化镓插头', store: 'S2', category: '数码', unit_price: 89, qty: 1, subsidy: true },
    { id: 'I5', name: '保湿精华面霜', store: 'S3', category: '美妆', unit_price: 179, qty: 1, subsidy: false },
    { id: 'I6', name: '凑单便携护手霜', store: 'S3', category: '美妆', unit_price: 22, qty: 1, subsidy: false, optional: true },
  ],
  stores: [
    { store: 'S1', free_threshold: 199, ship_fee: 10 },
    { store: 'S2', free_threshold: 149, ship_fee: 8 },
    { store: 'S3', free_threshold: 199, ship_fee: 12 },
  ],
  activities: [
    { id: 'A1', type: 'buy_n_free_1', store: 'S1', category: '服饰', n: 3 },
  ],
  coupons: [
    { id: 'C1', store: 'S1', threshold: 350, discount: 45, mutex_group: 'M1' },
    { id: 'C2', store: 'S2', threshold: 260, discount: 35, mutex_group: 'M1' },
    { id: 'C3', store: 'S3', threshold: 190, discount: 25, mutex_group: null },
  ],
  cross_store: { every: 300, discount: 40, max_times: 1 },
  payment_promos: [
    { id: 'P1', threshold: 450, discount: 25, base_stage: 'after_cross', mutex_coupon_groups: ['M1'] },
  ],
};

export const ExperienceMode: React.FC<ExperienceModeProps> = ({
  problems,
  featuredCases,
  activeTextVersion,
  activeMmVersion,
  versionPacks,
  ensureVersionLoaded,
  liveConfig,
  onOpenResearch,
  externalJumpProblemId,
  onConsumeExternalJump,
}) => {
  const [inputMode, setInputMode] = useState<'screenshot' | 'text' | 'custom'>('screenshot');
  const [selectedFeaturedId, setSelectedFeaturedId] = useState<string>(featuredCases[0]?.id || '');
  const [selectedProblemId, setSelectedProblemId] = useState<string>(
    featuredCases[0]?.problem_id || problems[0]?.problem_id || ''
  );
  const [oodOverride, setOodOverride] = useState<{ imageUrl: string; ops: string[] } | null>(null);
  const [editedProblem, setEditedProblem] = useState<ProblemV2 | null>(null);
  const [browseOpen, setBrowseOpen] = useState(false);
  const [showMoreCases, setShowMoreCases] = useState(false);
  const [browseQuery, setBrowseQuery] = useState('');
  const [browseSplit, setBrowseSplit] = useState('ALL');
  const [trace, setTrace] = useState<ProblemTrace | null>(null);
  const [loadingTrace, setLoadingTrace] = useState(false);
  const [liveStatusMsg, setLiveStatusMsg] = useState<string | null>(null);

  const problemsMap = useMemo(() => new Map(problems.map((p) => [p.problem_id, p])), [problems]);

  // Handle jump from Research Mode Cross-Version Arena
  useEffect(() => {
    if (externalJumpProblemId && problemsMap.has(externalJumpProblemId)) {
      setInputMode('screenshot');
      setSelectedProblemId(externalJumpProblemId);
      setSelectedFeaturedId('');
      setOodOverride(null);
      setEditedProblem(null);
      onConsumeExternalJump?.();
    }
  }, [externalJumpProblemId, problemsMap, onConsumeExternalJump]);

  const currentBenchmark = problemsMap.get(selectedProblemId) || problems[0];
  const baseProblem: ProblemV2 = inputMode === 'custom' ? CUSTOM_SANDBOX_PROBLEM : currentBenchmark.problem;
  const activeProblem: ProblemV2 = editedProblem || baseProblem;
  const isEdited = inputMode === 'custom' || editedProblem !== null;

  const activeVersion = inputMode === 'text' ? activeTextVersion : activeMmVersion;
  const activeVersionPack = activeVersion ? versionPacks[activeVersion.id] : undefined;
  const modelRecord = !isEdited && activeVersionPack ? activeVersionPack.records[currentBenchmark.problem_id] : null;

  // Ensure active version pack is loaded
  useEffect(() => {
    if (activeVersion?.id) {
      ensureVersionLoaded(activeVersion.id);
    }
  }, [activeVersion?.id, ensureVersionLoaded]);

  // Lazy-load real trajectory shard for current problem & version
  useEffect(() => {
    if (isEdited || !activeVersion || !currentBenchmark) {
      setTrace(null);
      return;
    }
    let cancelled = false;
    setLoadingTrace(true);
    loadProblemTrace(currentBenchmark.split, currentBenchmark.problem_id, activeVersion.id)
      .then((res) => {
        if (!cancelled) setTrace(res);
      })
      .finally(() => {
        if (!cancelled) setLoadingTrace(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentBenchmark?.problem_id, currentBenchmark?.split, activeVersion?.id, isEdited]);

  // Real-time CPU Exact Solver + CouDan Advisor
  const { solved, solveError, suggestions } = useMemo(() => {
    try {
      const s = solveExactV2(activeProblem);
      const sugg = analyzeCoudanSuggestions(activeProblem, s);
      return { solved: s, solveError: null as string | null, suggestions: sugg };
    } catch (err) {
      return {
        solved: null,
        solveError: err instanceof Error ? err.message : '求解失败',
        suggestions: [],
      };
    }
  }, [activeProblem]);

  const provenance: ProvenanceMode = isEdited ? 'CPU_REALTIME' : 'HISTORICAL_REPLAY';

  const visibleFeatured = useMemo(() => {
    if (inputMode === 'custom') return [];
    return featuredCases.filter((c) => c.modality === inputMode);
  }, [featuredCases, inputMode]);
  const featuredPreview = visibleFeatured.slice(0, 3);
  const selectedExtraCase = visibleFeatured.slice(3).find((fc) => fc.id === selectedFeaturedId);
  const displayedCases = showMoreCases
    ? visibleFeatured
    : selectedExtraCase
      ? [...featuredPreview.slice(0, 2), selectedExtraCase]
      : featuredPreview;

  const handleSelectFeatured = (fc: FeaturedCase) => {
    setSelectedFeaturedId(fc.id);
    setSelectedProblemId(fc.problem_id);
    setEditedProblem(null);
    setLiveStatusMsg(null);
    if (fc.ood_image_url && fc.ood_ops) {
      setOodOverride({ imageUrl: fc.ood_image_url, ops: fc.ood_ops });
    } else {
      setOodOverride(null);
    }
  };

  const handleSwitchInputMode = (m: 'screenshot' | 'text' | 'custom') => {
    setInputMode(m);
    setShowMoreCases(false);
    setEditedProblem(null);
    setOodOverride(null);
    setLiveStatusMsg(null);
    if (m !== 'custom') {
      const first = featuredCases.find((c) => c.modality === m);
      if (first) handleSelectFeatured(first);
    }
  };

  const handleApplyVirtualItem = (item: ItemV2) => {
    setEditedProblem({
      ...activeProblem,
      items: [...activeProblem.items, item],
    });
  };

  const handleTryLiveInference = async () => {
    setLiveStatusMsg('正在检测实时推理网关...');
    const res = await invokeLiveInference(liveConfig, {
      modality: inputMode === 'text' ? 'text' : 'screenshot',
      problem: activeProblem,
      imageUrl: oodOverride?.imageUrl || currentBenchmark.image_url,
    });
    setLiveStatusMsg(res.message);
  };

  const filteredBrowse = useMemo(() => {
    const q = browseQuery.trim().toLowerCase();
    return problems.filter((p) => {
      if (browseSplit !== 'ALL' && p.split !== browseSplit) return false;
      if (!q) return true;
      return (
        p.problem_id.toLowerCase().includes(q) ||
        p.split.toLowerCase().includes(q) ||
        p.combo_signature.toLowerCase().includes(q)
      );
    });
  }, [problems, browseQuery, browseSplit]);

  const splits = useMemo(() => ['ALL', ...new Set(problems.map((p) => p.split))], [problems]);

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-white px-5 py-5 sm:px-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950">购物车怎么结算最省钱？</h1>
          <p className="max-w-xl text-sm leading-relaxed text-slate-600">
            选一个截图或文字案例，看看商品怎么分单、优惠券怎么用。也可以改数量或价格，试算新的实付金额。
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenResearch}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          查看模型与实验 →
        </button>
      </section>
      {/* Top Scenario & Modality Selector Strip */}
      <section className="card-elevated rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Modality Pills */}
          <div className="inline-flex flex-wrap items-center p-1 rounded-xl bg-slate-900/[0.045] border border-slate-900/[0.06] self-start">
            <button
              type="button"
              onClick={() => handleSwitchInputMode('screenshot')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                inputMode === 'screenshot' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5 text-[#E54D2E]" />
              <span>截图案例</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchInputMode('text')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                inputMode === 'text' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5 text-blue-600" />
              <span>文字案例</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchInputMode('custom')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                inputMode === 'custom' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Plus className="w-3.5 h-3.5 text-emerald-600" />
              <span>自定义购物车</span>
            </button>
          </div>

          {/* Right Utilities: Browse 284 & Reserved Live Inference Trigger */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setBrowseOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <Search className="w-3.5 h-3.5 text-slate-400" />
              <span>浏览 284 道评测案例</span>
            </button>

            {liveConfig.enabled && liveConfig.endpointUrl && <button
              type="button"
              onClick={handleTryLiveInference}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-50/90 border border-amber-200/90 text-amber-900 hover:bg-amber-100/80 transition-colors cursor-pointer"
            >
              <Radio className="w-3.5 h-3.5 text-amber-600" />
              <span>发起实时模型推理</span>
            </button>}
          </div>
        </div>

        {liveStatusMsg && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2">
            <span>{liveStatusMsg}</span>
            <button
              type="button"
              onClick={() => setLiveStatusMsg(null)}
              className="text-amber-700 hover:text-amber-950 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Curated Featured Case Cards */}
        {visibleFeatured.length > 0 && (
          <div id="featured-cases" className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {displayedCases.map((fc) => {
              const active = fc.id === selectedFeaturedId && !editedProblem;
              return (
                <button
                  key={fc.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectFeatured(fc)}
                  className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                    active
                      ? 'bg-[#111827] text-white border-[#111827] shadow-sm'
                      : 'bg-[#FAFAF8] text-slate-900 border-slate-200/80 hover:border-slate-300 hover:bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 mb-1">
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                        active ? 'bg-[#E54D2E] text-white' : 'bg-white border border-slate-200 text-slate-700'
                      }`}
                    >
                      {fc.badge}
                    </span>
                  </div>
                  <div className="text-sm font-semibold">{fc.title}</div>
                  <p className={`text-xs mt-1 leading-relaxed ${active ? 'text-slate-300' : 'text-slate-600'}`}>
                    {fc.subtitle}
                  </p>
                </button>
              );
            })}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {visibleFeatured.length > 3 && (
            <button
              type="button"
              aria-expanded={showMoreCases}
              aria-controls="featured-cases"
              onClick={() => setShowMoreCases((shown) => !shown)}
              className="text-xs font-semibold text-slate-600 hover:text-slate-950 underline underline-offset-4 cursor-pointer"
            >
              {showMoreCases ? '收起更多案例' : '查看更多案例'}
            </button>
          )}
          <a href="#checkout-results" className="text-xs font-semibold text-[#B9381E] hover:underline lg:hidden">
            查看拆单结果 ↓
          </a>
        </div>

        {inputMode === 'custom' && (
          <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80 flex items-center gap-2.5 text-xs text-emerald-950">
            <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              修改商品、数量或优惠条件，系统会立即重算拆单方案和实付金额。
            </span>
          </div>
        )}
      </section>

      {/* Main 2-Column Interactive Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: Perception (Screenshot or Text Brief) + Live Editable Cart */}
        <div className="lg:col-span-5 space-y-5">
          {inputMode === 'screenshot' && currentBenchmark && (
            <ScreenshotViewer
              problem={currentBenchmark}
              displayImageUrl={oodOverride?.imageUrl || currentBenchmark.image_url}
              oodOps={oodOverride?.ops}
              modelRecord={modelRecord}
              isEdited={isEdited}
            />
          )}

          {inputMode === 'text' && currentBenchmark && (
            <div className="card-elevated rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-blue-600" />
                  <h3 className="text-sm font-semibold text-slate-900">文字案例原文</h3>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 text-[11px] font-mono">
                  {currentBenchmark.problem_id} · {currentBenchmark.split}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-[#FAFAF8] border border-slate-200/80 text-xs text-slate-700 leading-relaxed whitespace-pre-wrap max-h-[340px] overflow-y-auto font-mono">
                {currentBenchmark.orig_text_prompt}
              </div>
            </div>
          )}

          <CartEditor
            problem={activeProblem}
            isEdited={isEdited}
            onChange={(next) => setEditedProblem(next)}
            onReset={() => setEditedProblem(null)}
          />
        </div>

        {/* Right Column: Decision Report + CouDan + Verification & Self-Correction Trace */}
        <div id="checkout-results" className="lg:col-span-7 space-y-5 scroll-mt-20">
          {solveError ? (
            <div className="card-elevated rounded-2xl p-6 text-sm text-red-700 bg-red-50/60 border-red-200">
              <strong>计价求解提示：</strong> {solveError}
            </div>
          ) : solved ? (
            <>
              <DecisionReport
                problem={activeProblem}
                solved={solved}
                provenance={provenance}
                activeVersion={activeVersion}
                modelRecord={modelRecord}
                isEdited={isEdited}
              />

              <CoudanPanel suggestions={suggestions} onApplyVirtualItem={handleApplyVirtualItem} />

              <VerificationTrace
                solved={solved}
                isEdited={isEdited}
                activeVersion={activeVersion}
                modelRecord={modelRecord}
                trace={trace}
                loadingTrace={loadingTrace}
              />
            </>
          ) : null}
        </div>
      </div>

      {/* Searchable 284-Problem Browser Modal */}
      {browseOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setBrowseOpen(false)}
        >
          <div
            className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[82vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">浏览全部 284 道固定评测真实案例</h3>
                <p className="text-xs text-slate-500">支持纯文本与多模态双轨同题切换，任意一题均带高清截图与实时编辑重算</p>
              </div>
              <button
                type="button"
                onClick={() => setBrowseOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={browseQuery}
                  onChange={(e) => setBrowseQuery(e.target.value)}
                  placeholder="搜索题号（如 T2_K3_01、HO_B_OPT、PAY_MTX）..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <select
                value={browseSplit}
                onChange={(e) => setBrowseSplit(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              >
                {splits.map((sp) => (
                  <option key={sp} value={sp}>
                    {sp === 'ALL' ? `全部分桶 (${problems.length})` : sp}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {filteredBrowse.map((p) => {
                const isSel = p.problem_id === selectedProblemId && inputMode !== 'custom';
                return (
                  <button
                    key={p.problem_id}
                    type="button"
                    onClick={() => {
                      if (inputMode === 'custom') setInputMode('screenshot');
                      setSelectedProblemId(p.problem_id);
                      setSelectedFeaturedId('');
                      setOodOverride(null);
                      setEditedProblem(null);
                      setBrowseOpen(false);
                    }}
                    className={`w-full text-left px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isSel
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white hover:bg-slate-50 border-slate-200/80 text-slate-900'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-xs font-semibold truncate">{p.problem_id}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                          p.is_unseen_rule
                            ? 'bg-amber-100 text-amber-900'
                            : isSel
                              ? 'bg-white/15 text-white'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {p.split}
                      </span>
                      <span className={`text-[11px] ${isSel ? 'text-slate-300' : 'text-slate-500'}`}>
                        {p.problem.items.length} 商品 · {p.problem.coupons.length} 券 · 拆 {p.ground_truth.optimal_num_checkouts} 单
                      </span>
                    </div>
                    <span className="text-xs font-mono font-semibold tabular-nums shrink-0">
                      最优 ¥{(p.ground_truth.optimal_total_cents / 100).toFixed(2)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
