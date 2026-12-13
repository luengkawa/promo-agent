import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CheckCircle2, Info, Lock, Shield, Sparkles } from 'lucide-react';
import { ProvenanceBadge } from '../ProvenanceBadge';

interface OverviewTabProps {
  metrics: any;
  onGoArena: () => void;
}

export const OverviewTab: React.FC<OverviewTabProps> = ({ metrics, onGoArena }) => {
  const cond = metrics.experimental_conditions;
  const prog = metrics.progression_284 || [];

  return (
    <div className="space-y-6">
      {/* Dual-Track Flagship Experimental Conditions Comparison (94.0% vs 96.83%) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Card 1: Pure Text 94.0% */}
        <div className="card-elevated rounded-2xl p-5 sm:p-6 flex flex-col justify-between space-y-4 border-t-4 border-t-blue-600">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-semibold uppercase tracking-wider text-blue-700">
                Promo-RLVR · 纯文本方向（已验证历史基线）
              </span>
              <ProvenanceBadge mode="HISTORICAL_REPLAY" detail="固定 284 题" />
            </div>

            <div className="flex items-baseline gap-3 flex-wrap">
              <span className="text-4xl font-bold tracking-tight text-slate-950 tabular-nums">94.0%</span>
              <span className="text-sm font-mono text-slate-600 tabular-nums">{cond.text_baseline.exact_fraction}</span>
              <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 text-xs font-medium tabular-nums">
                真实建模一致率 {cond.text_baseline.mc_strict_pct}% ({cond.text_baseline.mc_fraction.split(' ')[0]}/284)
              </span>
            </div>

            <div className="space-y-1.5 text-xs text-slate-600 leading-relaxed pt-1">
              <p>
                <strong className="text-slate-800">模型与训练：</strong>
                {cond.text_baseline.model}
              </p>
              <p>
                <strong className="text-slate-800">评测条件与策略：</strong>
                {cond.text_baseline.inference_strategy}
              </p>
              <p>
                <strong className="text-slate-800">题集构成：</strong>
                {cond.text_baseline.dataset}
              </p>
              <p>
                <strong className="text-slate-800">零泄露审计：</strong>
                {cond.text_baseline.zero_leakage}
              </p>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200/70 text-[11px] text-blue-900 flex items-start gap-2">
            <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <span>{cond.text_baseline.status_note}</span>
          </div>
        </div>

        {/* Card 2: Multimodal v2.5 96.83% */}
        <div className="card-elevated rounded-2xl p-5 sm:p-6 flex flex-col justify-between space-y-4 border-t-4 border-t-[#E54D2E]">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#C83B1F]">
                MM-Promo-Agent v2.5 R3 · 多模态完整系统
              </span>
              <ProvenanceBadge mode="HISTORICAL_REPLAY" detail="混合 Post-BoN 实测" />
            </div>

            <div className="flex items-baseline gap-3 flex-wrap">
              <span className="text-4xl font-bold tracking-tight text-slate-950 tabular-nums">96.83%</span>
              <span className="text-sm font-mono text-slate-600 tabular-nums">{cond.multimodal_v25.exact_fraction}</span>
              <span className="px-2 py-0.5 rounded-full bg-[#FEF2F0] text-[#C83B1F] text-xs font-medium tabular-nums">
                mc_strict {cond.multimodal_v25.mc_strict_pct}% · 未见规则 {cond.multimodal_v25.unseen_pct}%
              </span>
            </div>

            <div className="space-y-1.5 text-xs text-slate-600 leading-relaxed pt-1">
              <p>
                <strong className="text-slate-800">系统架构：</strong>
                {cond.multimodal_v25.model}
              </p>
              <p>
                <strong className="text-slate-800">严格口径声明：</strong>
                {cond.multimodal_v25.inference_strategy}
              </p>
              <p>
                <strong className="text-slate-800">已见 / 未见分桶：</strong>
                已见规则 {cond.multimodal_v25.seen_fraction}；留出未见规则 {cond.multimodal_v25.unseen_fraction}（36 组对抗函数等价审计 <strong>46/46 = 100%</strong>）
              </p>
              <p>
                <strong className="text-slate-800">新增推理成本：</strong>
                {cond.multimodal_v25.added_cost}
              </p>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200/80 text-[11px] text-amber-950 flex items-start gap-2">
            <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              <strong>严守实验口径边界：</strong>96.83% 为「233 题既有 v2.3 BoN@6 产物 + 51 题真实新增冻结 9B 局部修复推理」的混合系统实测结果（+39 救回 / -0 退化，McNemar p=3.64e-12），非 284 题从零重跑。
            </span>
          </div>
        </div>
      </div>

      {/* End-to-End 284 Progression Interactive Chart */}
      <div className="card-elevated rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              全代际演进对比（同一套 284 题固定盲测基准：纯文本 vs 多模态）
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              对比严格最优通过率（Strict Opt）与真实建模一致率（mc_strict），悬停查看各代平均采样次数与未见规则表现
            </p>
          </div>
          <button
            type="button"
            onClick={onGoArena}
            className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors cursor-pointer"
          >
            进入同题多版本对比实验室 →
          </button>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="h-[345px] min-w-[620px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={prog} margin={{ top: 12, right: 20, left: 32, bottom: 56 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#4B5563' }}
                angle={-22}
                textAnchor="end"
                interval={0}
                height={80}
              />
              <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#6B7280' }} />
              <Tooltip
                contentStyle={{
                  borderRadius: '12px',
                  border: '1px solid rgba(15,23,42,0.1)',
                  fontSize: '12px',
                  boxShadow: '0 8px 24px rgba(15,23,42,0.08)',
                }}
                formatter={(value: any, name: string) => [`${Number(value).toFixed(2)}%`, name]}
              />
              <Legend verticalAlign="top" height={32} wrapperStyle={{ fontSize: '12px' }} />
              <Bar dataKey="strict_opt" name="严格最优率 (strict_opt)" radius={[6, 6, 0, 0]} maxBarSize={32}>
                {prog.map((entry: any) => (
                  <Cell
                    key={entry.id}
                    fill={
                      entry.id === 'mm_v25_r3'
                        ? '#E54D2E'
                        : entry.id === 'text_9b_abon4'
                          ? '#2563EB'
                          : entry.track === 'text'
                            ? '#60A5FA'
                            : '#F59E0B'
                    }
                  />
                ))}
              </Bar>
              <Bar dataKey="mc_strict" name="真实建模一致率 (mc_strict)" fill="#0F172A" fillOpacity={0.22} radius={[6, 6, 0, 0]} maxBarSize={32} />
            </BarChart>
          </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Three Anti-Leakage Defenses & Engineering Foundations */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="card-elevated rounded-2xl p-5 space-y-2">
          <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center">
            <Lock className="w-4 h-4" />
          </div>
          <h4 className="text-sm font-semibold text-slate-900">防线 1 · 沙盒真值彻底隔离</h4>
          <p className="text-xs text-slate-600 leading-relaxed">
            多模态模式下沙盒绝不读取真值 <code className="px-1 bg-slate-100 rounded">rec["problem"]</code>，仅在模型输出合法 <code className="px-1 bg-slate-100 rounded">&lt;transcript&gt;</code> 后才把模型自提结构写入沙盒变量 <code className="px-1 bg-slate-100 rounded">PROBLEM</code>，根除绕过看图的可能。
          </p>
        </div>

        <div className="card-elevated rounded-2xl p-5 space-y-2">
          <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center">
            <Shield className="w-4 h-4" />
          </div>
          <h4 className="text-sm font-semibold text-slate-900">防线 2 · 引擎报错全字段脱敏</h4>
          <p className="text-xs text-slate-600 leading-relaxed">
            计价模拟器开启 <code className="px-1 bg-slate-100 rounded">redact_errors=True</code>，报错中隐去真实门槛金额、目标店铺、互斥组名与缺漏商品 ID，防止模型借工具试错反推图上真值。
          </p>
        </div>

        <div className="card-elevated rounded-2xl p-5 space-y-2">
          <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <h4 className="text-sm font-semibold text-slate-900">防线 3 · 行为指纹零等价 & 40 翻转对</h4>
          <p className="text-xs text-slate-600 leading-relaxed">
            全部训练匿名规则经 5×50 随机向量行为指纹审计与留出新规则 <strong>0.0% 等价</strong>；40 组单字段视觉反事实翻转对实现 <strong>100% 转写翻转率、0/40 旁路作弊嫌疑</strong>。
          </p>
        </div>
      </div>
    </div>
  );
};
