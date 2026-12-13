import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Cpu, Sparkles, TrendingUp, Zap } from 'lucide-react';

interface ScalingUnseenTabProps {
  metrics: any;
}

const SPLIT_LABELS: Record<string, string> = {
  T0: 'T0 常规',
  T1: 'T1 补贴互斥',
  PAY_MTX: 'PAY 互斥',
  PAY_ORD: 'PAY 顺序',
  PAY_THR: 'PAY 临界',
  HELDOUT_B_OPT: '可选凑单',
  HELDOUT_B_LARGE: '超大密集车',
  T2: '未见:买N免1',
  HELDOUT_A_UNSEEN: '未见:第k件特价',
};

export const ScalingUnseenTab: React.FC<ScalingUnseenTabProps> = ({ metrics }) => {
  const vs = metrics.version_summaries || {};
  const v25 = metrics.v25_frozen_audit;
  const tts = metrics.tts_and_scaling;

  const splitKeys = ['T0', 'T1', 'PAY_MTX', 'PAY_ORD', 'PAY_THR', 'HELDOUT_B_OPT', 'HELDOUT_B_LARGE', 'T2', 'HELDOUT_A_UNSEEN'];

  const splitChartData = splitKeys.map((sp) => ({
    split: SPLIT_LABELS[sp] || sp,
    isUnseen: sp === 'T2' || sp === 'HELDOUT_A_UNSEEN',
    mm_v1: Number(((vs.mm_v1_grpo?.by_split?.[sp]?.strict_opt ?? 0) * 100).toFixed(1)),
    mm_v23_bon6: Number(((vs.mm_v23_bon6?.by_split?.[sp]?.strict_opt ?? 0) * 100).toFixed(1)),
    text_9b_abon4: Number(((vs.text_9b_abon4?.by_split?.[sp]?.strict_opt ?? 0) * 100).toFixed(1)),
    mm_v25_r3: Number(((vs.mm_v25_r3?.by_split?.[sp]?.strict_opt ?? 0) * 100).toFixed(1)),
  }));

  const pareto284 = (tts.pareto_points || []).filter((p: any) => p.track === '284');

  return (
    <div className="space-y-6">
      {/* 1. 9-Split Generalization Comparison */}
      <div className="card-elevated rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#E54D2E]" />
            <span>未见规则泛化与 9 大题型分桶全景（284 题留出盲测）</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            训练与提示词全程零接触 <code className="px-1 bg-slate-100 rounded">buy_n_free_1</code>（67 题）与{' '}
            <code className="px-1 bg-slate-100 rounded">nth_fixed</code>（20 题）；纯文本 9B 自适应采样达 81.6%，多模态 v2.5 R3 击穿至 <strong>95.40% (83/87)</strong>
          </p>
        </div>

        <div className="h-[330px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={splitChartData} margin={{ top: 10, right: 16, left: 0, bottom: 26 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
              <XAxis dataKey="split" tick={{ fontSize: 11, fill: '#374151' }} interval={0} angle={-14} textAnchor="end" height={46} />
              <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
              <Tooltip contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Bar dataKey="mm_v1" name="MM v1 GRPO (63.4%)" fill="#94A3B8" radius={[3, 3, 0, 0]} maxBarSize={16} />
              <Bar dataKey="mm_v23_bon6" name="MM v2.3 BoN@6 (83.1%)" fill="#F59E0B" radius={[3, 3, 0, 0]} maxBarSize={16} />
              <Bar dataKey="text_9b_abon4" name="Text 9B BoN@4 (94.0%)" fill="#2563EB" radius={[3, 3, 0, 0]} maxBarSize={16} />
              <Bar dataKey="mm_v25_r3" name="MM v2.5 R3 (96.83% ★)" fill="#E54D2E" radius={[3, 3, 0, 0]} maxBarSize={16} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 2. v2.5 R1 -> R2 -> R3 Iteration & 36-Input Function Equivalence Audit */}
      <div className="card-elevated rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-amber-600" />
              <span>v2.5 免训练冻结修复三轮迭代（R1 → R2 → R3）与 36 组对抗函数等价审计</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              严格零重训、零规则泄露、零退化；独立核算 L4 新增推理成本（仅 122 次调用 / 439.8s / 折合 +0.43 次/题）
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold tabular-nums">
            36 组对抗函数等价：46 / 46 (100.0%) 零反例
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse tabular-nums">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-2 font-medium">迭代阶段</th>
                <th className="py-2 px-2 text-right font-medium">总计 (284)</th>
                <th className="py-2 px-2 text-right font-medium">mc_strict</th>
                <th className="py-2 px-2 text-right font-medium">未见 (87)</th>
                <th className="py-2 px-2 text-right font-medium">买N免1 / 第k特价</th>
                <th className="py-2 px-2 font-medium">救回 / 退化</th>
                <th className="py-2 pl-2 font-medium">36组函数等价审计</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {v25.iterations.map((row: any) => (
                <tr key={row.stage} className={row.stage.includes('★') ? 'bg-orange-50/70 font-semibold' : ''}>
                  <td className="py-2.5 pr-2 text-slate-900">
                    <div>{row.stage}</div>
                    <div className="text-[11px] font-normal text-slate-500">{row.note}</div>
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono">{row.overall != null ? `${row.overall.toFixed(2)}%` : '—'}</td>
                  <td className="py-2.5 px-2 text-right font-mono">{row.mc_strict != null ? `${row.mc_strict.toFixed(2)}%` : '—'}</td>
                  <td className="py-2.5 px-2 text-right font-mono text-[#E54D2E]">{row.unseen != null ? `${row.unseen.toFixed(2)}%` : '—'}</td>
                  <td className="py-2.5 px-2 text-right font-mono">
                    {row.buy_n_free_1 != null ? `${row.buy_n_free_1.toFixed(2)}% / ${row.nth_fixed.toFixed(2)}%` : '—'}
                  </td>
                  <td className="py-2.5 px-2 font-mono text-emerald-700">{row.rescued_regressed}</td>
                  <td className="py-2.5 pl-2 font-mono">{row.func_36_audit}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Test-Time Scaling (V1 N=1..8 & Adaptive BoN Compute Efficiency) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 card-elevated rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900">推理时扩展（TTS N=1,2,4,8 引擎重排 vs 多数投票）</h3>
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            经典交叉点：小预算（N=1,2,4）在线 RL（DAPO/GRPO）胜出；大预算（N=8）SFT-V2 凭高多样性反超至 52.5%；而 <strong>Agent-GRPO TTS-4 仅需 1,165 tokens（省 63% 算力）即达 Strict Joint 42.0%</strong>，碾压单轮 N=8（32.0%）。
          </p>

          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={tts.v1_tts_curves} margin={{ top: 8, right: 16, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="n" tickFormatter={(v) => `N=${v}`} tick={{ fontSize: 11 }} />
                <YAxis domain={[25, 58]} unit="%" tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line type="monotone" dataKey="sft_v2_rerank" name="SFT-V2 引擎重排" stroke="#059669" strokeWidth={2.2} />
                <Line type="monotone" dataKey="dapo_rerank" name="DAPO 引擎重排" stroke="#2563EB" strokeWidth={2.2} />
                <Line type="monotone" dataKey="grpo_v2_rerank" name="GRPO-V2 引擎重排" stroke="#E54D2E" strokeWidth={2} />
                <Line type="monotone" dataKey="dapo_maj" name="DAPO 多数投票 (基线)" stroke="#94A3B8" strokeDasharray="4 4" strokeWidth={1.8} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-6 card-elevated rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-[#E54D2E]" />
            <h3 className="text-sm font-semibold text-slate-900">零真值自适应采样（Adaptive BoN）精度-算力帕累托</h3>
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            仅靠可观测自洽信号（合法且 Python 自算 == 引擎实付）提前早停，未自洽难题才重采样并按官方合法最小实付单调择优（<strong>零真值泄露，Oracle 命中率 100.0%</strong>）：
          </p>

          <div className="space-y-2.5 pt-1">
            {pareto284.map((p: any) => (
              <div
                key={p.name}
                className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                  p.name.includes('v2.5')
                    ? 'bg-[#FEF7F5] border-[#E54D2E]/30'
                    : p.name.includes('Text 9B Adaptive')
                      ? 'bg-blue-50/70 border-blue-200'
                      : 'bg-[#FAFAF8] border-slate-200/80'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900">{p.name}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{p.compute_saving}</div>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <div className="text-sm font-bold text-slate-950 font-mono">{p.strict_opt.toFixed(2)}%</div>
                  <div className="text-[10px] text-slate-500 font-mono">
                    均耗 {p.attempts.toFixed(2)} 次/题 · mc {p.mc_strict.toFixed(1)}%
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
