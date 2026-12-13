import React, { useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, AlertCircle, CheckCircle2, ShieldCheck } from 'lucide-react';

interface TrainingTabProps {
  metrics: any;
}

export const TrainingTab: React.FC<TrainingTabProps> = ({ metrics }) => {
  const [curveTrack, setCurveTrack] = useState<'mm_grpo' | 'mm_sft' | 'text_9b' | 'agent_4b' | 'v1_rl'>('mm_grpo');
  const [v1MetricKey, setV1MetricKey] = useState<'reward' | 'legal' | 'break_single' | 'exact_opt'>('reward');

  const tc = metrics.training_curves;
  const rd = metrics.reward_design;

  // Merge V1 RL curves by step index for clean multi-series overlay
  const v1Merged = (tc.v1_dapo || []).map((row: any, idx: number) => ({
    step: row.step,
    dapo: row[v1MetricKey],
    grpo_v2: tc.v1_grpo_v2?.[idx]?.[v1MetricKey],
    grpo_random: tc.v1_grpo_random?.[idx]?.[v1MetricKey],
    grpo_strict_math: tc.v1_grpo_strict_math?.[idx]?.[v1MetricKey],
  }));

  return (
    <div className="space-y-6">
      {/* Interactive Training Curves Panel */}
      <div className="card-elevated rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-600" />
              <span>真实后训练动态曲线（直接解析自训练 metrics.jsonl）</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              覆盖纯文本 SFT/GRPO/DAPO/Agent-GRPO、9B Text GRPO 与多模态 MM-SFT / Traj-KL GRPO 全链路训练日志
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'mm_grpo', label: '多模态 v2.3 Traj-KL GRPO' },
              { id: 'mm_sft', label: '多模态 v2.3 SFT 收敛' },
              { id: 'text_9b', label: '纯文本 9B GRPO' },
              { id: 'agent_4b', label: '纯文本 4B Agent-GRPO' },
              { id: 'v1_rl', label: 'V1 4B GRPO vs DAPO 对比' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setCurveTrack(t.id as any)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  curveTrack === t.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {curveTrack === 'v1_rl' && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500">切换指标维度：</span>
            {[
              { id: 'reward', label: 'Mean Reward' },
              { id: 'legal', label: '合法率 (%)' },
              { id: 'break_single', label: '拆单探索率 (%)' },
              { id: 'exact_opt', label: '精确最优率 (%)' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setV1MetricKey(m.id as any)}
                className={`px-2 py-1 rounded-md font-medium cursor-pointer ${
                  v1MetricKey === m.id ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        )}

        <div className="h-[320px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            {curveTrack === 'mm_grpo' ? (
              <LineChart data={tc.mm_grpo_v23_traj_kl} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="step" tick={{ fontSize: 11 }} label={{ value: 'Mini-Step (6 Iters)', position: 'insideBottom', offset: -2, fontSize: 11 }} />
                <YAxis yAxisId="left" domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" domain={[0, 1.05]} tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line yAxisId="left" type="monotone" dataKey="r_perc" name="加权感知分 R_perc (%)" stroke="#059669" strokeWidth={2} dot={false} />
                <Line yAxisId="left" type="monotone" dataKey="legal" name="批次合法率 (%)" stroke="#2563EB" strokeWidth={2} dot={{ r: 2.5 }} />
                <Line yAxisId="left" type="monotone" dataKey="strict_opt" name="批次严格最优率 (%)" stroke="#E54D2E" strokeWidth={2.2} dot={{ r: 3 }} />
                <Line yAxisId="right" type="monotone" dataKey="reward" name="Mean Reward" stroke="#7C3AED" strokeWidth={1.8} strokeDasharray="4 4" dot={false} />
              </LineChart>
            ) : curveTrack === 'mm_sft' ? (
              <LineChart data={tc.mm_sft_v23} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="step" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line yAxisId="left" type="monotone" dataKey="loss" name="Assistant-Only SFT Loss" stroke="#E54D2E" strokeWidth={2.4} dot={false} />
                <Line yAxisId="right" type="monotone" dataKey="grad_norm" name="Grad Norm" stroke="#2563EB" strokeWidth={1.6} strokeDasharray="4 4" dot={false} />
              </LineChart>
            ) : curveTrack === 'text_9b' ? (
              <LineChart data={tc.text_9b_grpo} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="step" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="left" domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line yAxisId="left" type="monotone" dataKey="legal" name="合法率 (%)" stroke="#059669" strokeWidth={2} dot={false} />
                <Line yAxisId="left" type="monotone" dataKey="py_ok" name="Python 沙盒成功率 (%)" stroke="#2563EB" strokeWidth={2} dot={false} />
                <Line yAxisId="left" type="monotone" dataKey="strict_opt" name="Rollout 严格最优率 (%)" stroke="#E54D2E" strokeWidth={2.2} dot={{ r: 2.5 }} />
                <Line yAxisId="right" type="monotone" dataKey="reward" name="Mean Reward (v6)" stroke="#7C3AED" strokeWidth={1.8} strokeDasharray="4 4" dot={false} />
              </LineChart>
            ) : curveTrack === 'agent_4b' ? (
              <LineChart data={tc.agent_grpo} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="step" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="left" domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line yAxisId="left" type="monotone" dataKey="legal" name="合法率 (%)" stroke="#059669" strokeWidth={2} dot={false} />
                <Line yAxisId="left" type="monotone" dataKey="strict_opt" name="Strict Opt (%)" stroke="#E54D2E" strokeWidth={2.2} dot={false} />
                <Line yAxisId="left" type="monotone" dataKey="recovery" name="首错自修恢复率 (%)" stroke="#D97706" strokeWidth={1.8} dot={false} />
                <Line yAxisId="right" type="monotone" dataKey="reward" name="Reward" stroke="#2563EB" strokeWidth={2} strokeDasharray="4 4" dot={false} />
              </LineChart>
            ) : (
              <LineChart data={v1Merged} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="step" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line type="monotone" dataKey="grpo_random" name="GRPO-Random (Pass@1 38.5%)" stroke="#E54D2E" strokeWidth={2.2} dot={false} />
                <Line type="monotone" dataKey="dapo" name="Dr.GRPO / DAPO (拆单 47.5%)" stroke="#2563EB" strokeWidth={2.2} dot={false} />
                <Line type="monotone" dataKey="grpo_v2" name="GRPO-V2 (Control)" stroke="#059669" strokeWidth={1.8} dot={false} />
                <Line type="monotone" dataKey="grpo_strict_math" name="GRPO-StrictMath" stroke="#D97706" strokeWidth={1.6} strokeDasharray="4 4" dot={false} />
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>

        <div className="p-3.5 rounded-xl bg-[#FAFAF8] border border-slate-200/80 text-xs text-slate-600 leading-relaxed">
          {curveTrack === 'mm_grpo' && (
            <>
              <strong>多模态 Traj-KL GRPO 诊断：</strong>采用单轨迹有效 token 长度归一化（<code className="px-1 bg-white rounded">--norm-mode traj</code>）与 5 组全对已见规则纯 KL 系泊（<code className="px-1 bg-white rounded">--kl-anchor-beta 0.06</code>），全程 KL 稳定在 <code className="px-1 bg-white rounded">0 ~ 3.6e-5</code>、loss 偏差收敛至 <code className="px-1 bg-white rounded">±0.005</code>（较 Token-Sum 缩小 170 倍），0 OOM 跑通 12K 长序列。
            </>
          )}
          {curveTrack === 'mm_sft' && (
            <>
              <strong>多模态 v2.3 Continued SFT：</strong>视觉塔 333 个张量全程冻结，仅对 LLM 128 个模块挂载 <code className="px-1 bg-white rounded">r=32, alpha=64</code> LoRA（可训练参数 58.2M / 0.61%），Assistant-Only Loss Masking 152 步平滑收敛至 <code className="px-1 bg-white rounded">loss = 0.0006</code>，0 跳过。
            </>
          )}
          {curveTrack === 'text_9b' && (
            <>
              <strong>纯文本 9B GRPO（Phase 4）：</strong>启用 <code className="px-1 bg-white rounded">v6_model_consistent</code> 奖励与 <code className="px-1 bg-white rounded">--max-step-kl 0.05</code> 尖峰跳过保护，5 轮全程 <strong>0 次 KL 尖峰跳过</strong>（KL 稳定在 <code className="px-1 bg-white rounded">3.5e-5 ~ 4.0e-4</code>），门控裁判器锁定 Iter 3 进入 284 题盲测达 94.0%。
            </>
          )}
          {curveTrack === 'agent_4b' && (
            <>
              <strong>纯文本 4B Multi-Turn Agent-GRPO：</strong>接入 <code className="px-1 bg-white rounded">simulate_promo_plan</code> 工具 60 步在线 RL，Reward 从 0.049 稳步拉升至 0.501，Hard OOD Strict Joint 达到单轮 RL 的 <strong>6 倍</strong>（仅消耗 286 tokens）。
            </>
          )}
          {curveTrack === 'v1_rl' && (
            <>
              <strong>V1 4B 在线 RL 对照：</strong>5 组实验策略熵稳定在 <code className="px-1 bg-white rounded">0.010–0.025 nats</code>（无熵坍缩），其中 <code className="px-1 bg-white rounded">DAPO (Clip-Higher=0.28)</code> 保持更高探索熵与最高拆单意愿（47.5%），<code className="px-1 bg-white rounded">GRPO-Random</code> 凭 Easy-Anchor 正梯度获得最高单次 Pass@1（38.5%）。
            </>
          )}
        </div>
      </div>

      {/* Multi-Turn RL Instability Mechanism & Reward Anti-Hacking Audits */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Multi-Turn RL Instability Diagnosis */}
        <div className="card-elevated rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-[#E54D2E]" />
            <h3 className="text-sm font-semibold text-slate-900">多轮 Agentic RL 两大失稳机理与解法</h3>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs tabular-nums">
            <div className="p-3.5 rounded-xl bg-red-50/70 border border-red-200/80">
              <div className="text-[11px] font-medium text-red-800">传统 Token-Sum GRPO</div>
              <div className="text-2xl font-bold text-red-700 mt-1">71.28%</div>
              <div className="text-[11px] text-red-700/85 mt-1">
                较 SFT 退化 <strong>-4.26 pp</strong> (p=0.0215)
              </div>
              <div className="text-[11px] text-slate-600 mt-2">
                失败重试轨迹长达 <strong>16,262 字符</strong>（正样本 2,502 字符的 <strong>6.5×</strong>），霸占梯度致 loss 正漂 +0.170
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-emerald-50/80 border border-emerald-200/80">
              <div className="text-[11px] font-medium text-emerald-800">Traj-Norm + KL-Anchor ★</div>
              <div className="text-2xl font-bold text-emerald-700 mt-1">84.04%</div>
              <div className="text-[11px] text-emerald-700/90 mt-1">
                较 v2.2 SFT <strong>+8.51 pp</strong> (p=0.0052)
              </div>
              <div className="text-[11px] text-slate-600 mt-2">
                单轨迹有效 token 归一化（loss 偏差降 <strong>170×</strong>）+ 全对已见规则纯 KL 系泊（seen 稳锁 <strong>96.6%–97.3%</strong>）
              </div>
            </div>
          </div>

          {/* Pure-Text v6_model_consistent offline replay */}
          <div className="p-3.5 rounded-xl bg-[#FAFAF8] border border-slate-200/80 space-y-1.5 text-xs">
            <div className="font-semibold text-slate-900 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-blue-600" />
              <span>纯文本 v6_model_consistent 防“写错公式碰巧答对”离线审计</span>
            </div>
            <p className="text-slate-600 leading-relaxed tabular-nums">
              在 Run-2 的 {rd.text_v6_replay.trajectories} 条轨迹 / {rd.text_v6_replay.groups} 组上 0 误差复现（max_diff={rd.text_v6_replay.max_abs_diff}）：将同组内「碰巧蒙对」轨迹的正优势比例从 <strong>100% → 58.3%</strong>（均值优势 <strong>+0.3809 → +0.0746</strong>），同时 <strong>79/79 (100%)</strong> 真实建模正优势完整保留。
            </p>
          </div>
        </div>

        {/* E2a Counterfactual Weighted Perception Reward Audit */}
        <div className="card-elevated rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-semibold text-slate-900">E2a 离线防刷分审计（480 轨迹 · 反事实加权感知奖励）</h3>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            用精确求解器对每个字段做反事实扰动定权（改字段致最优方案翻转权重 <strong>4.0</strong>、致总价变化 <strong>2.0</strong>、惰性字段 <strong>0.5</strong>），先经 120 题 × 4 采样离线审计确认绝不会把「抄对多数字段但算错订单」的轨迹排在最优单前面：
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-2 font-medium">奖励配置</th>
                  <th className="py-2 px-2 font-medium">严格倒挂</th>
                  <th className="py-2 px-2 font-medium">蒙对倒挂</th>
                  <th className="py-2 px-2 font-medium">全错组 r</th>
                  <th className="py-2 pl-2 font-medium text-right">Top-1 关键精度↑</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rd.mm_e2a_audit.map((row: any) => (
                  <tr key={row.config} className={row.config.includes('★') ? 'bg-emerald-50/60 font-semibold' : ''}>
                    <td className="py-2.5 pr-2 text-slate-900">{row.config}</td>
                    <td className="py-2.5 px-2 text-emerald-700 font-mono">{row.strict_inv}</td>
                    <td className="py-2.5 px-2 text-emerald-700 font-mono">{row.lucky_inv}</td>
                    <td className="py-2.5 px-2 font-mono">{row.pearson_r.toFixed(4)}</td>
                    <td className="py-2.5 pl-2 text-right font-mono">{row.top1_above_mean.toFixed(2)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
