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
import { GitCompare, Layers, Scale } from 'lucide-react';

interface AblationTabProps {
  metrics: any;
}

export const AblationTab: React.FC<AblationTabProps> = ({ metrics }) => {
  const v1Board = metrics.v1_leaderboard || [];
  const dev188 = metrics.dev188_rl_ablation || [];
  const t2x2 = metrics.text_2x2_ablation || [];
  const sm = metrics.strict_math_ablation;
  const e5 = metrics.visual_attribution.e5_dual_modal;

  return (
    <div className="space-y-6">
      {/* 1. Online RL vs Offline DPO vs Agentic Tool-Use (V1 Eval-200 14 Models) */}
      <div className="card-elevated rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Scale className="w-4 h-4 text-[#E54D2E]" />
            <span>消融一：在线 RL vs 离线 DPO vs 多轮工具调用（Eval-200 全范式 14 模型）</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            实证核心反差：离线 DPO 合法率高达 96.5% 但拆单率（Break-Single）坍缩为 0.0%；在线 GRPO/DAPO 将拆单率推升至 44.2%–47.5%；Multi-Turn Agent-GRPO 彻底击穿 4B 纯心算天花板
          </p>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="h-[340px] min-w-[720px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={v1Board} margin={{ top: 10, right: 20, left: 44, bottom: 68 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
              <XAxis
                dataKey="model"
                tick={{ fontSize: 10, fill: '#4B5563' }}
                angle={-24}
                textAnchor="end"
                interval={0}
                height={84}
              />
              <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
              <Tooltip contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
              <Legend verticalAlign="top" height={32} wrapperStyle={{ fontSize: '12px' }} />
              <Bar dataKey="strict_joint" name="Strict Joint (方案+金额双优 %)" fill="#E54D2E" radius={[4, 4, 0, 0]} maxBarSize={22} />
              <Bar dataKey="plan_opt" name="Plan Optimal (%)" fill="#2563EB" fillOpacity={0.78} radius={[4, 4, 0, 0]} maxBarSize={22} />
              <Bar dataKey="break_single" name="拆单探索率 Break-Single (%)" fill="#059669" fillOpacity={0.65} radius={[4, 4, 0, 0]} maxBarSize={22} />
            </BarChart>
          </ResponsiveContainer>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-red-50/70 border border-red-200/70">
            <div className="font-semibold text-red-900">离线 DPO 保守坍缩铁证</div>
            <p className="text-slate-600 mt-1 leading-relaxed">
              合法率 <strong>96.5%</strong>，但 <code className="px-1 bg-white rounded">Break-Single = 0.0%</code>、Strict Joint 跌至 <strong>2.0%</strong>——学会“合买一单绝不违规”的捷径。
            </p>
          </div>
          <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200/70">
            <div className="font-semibold text-blue-900">StrictMath 单变量对照</div>
            <p className="text-slate-600 mt-1 leading-relaxed">
              最优子集心算出错率 <strong>{sm.overall.ctrl_opt_math_err}% → {sm.overall.exp_opt_math_err}%</strong>（p={sm.overall.mcnemar_p} 无显著退化），定量证明治本之道是将算价卸载给工具引擎（出错率直接压至 <strong>0.0%</strong>）。
            </p>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/70">
            <div className="font-semibold text-emerald-900">4B 后训练 7.7× 击败 9B Base</div>
            <p className="text-slate-600 mt-1 leading-relaxed">
              GRPO-Random 4B（<strong>38.5%</strong>, 374 tok）大幅超越未后训练 Qwen3.5-9B Base（<strong>5.0%</strong>, 中难题 0.0%, 1934 tok）。
            </p>
          </div>
        </div>
      </div>

      {/* 2. Multi-Modal Dev-188 RL Stabilization Ablation */}
      <div className="card-elevated rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <GitCompare className="w-4 h-4 text-blue-600" />
            <span>消融二：多模态 Dev-Clean-188 RL 稳定化与防退化护栏消融</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            验证轨迹级归一化、已见规则 KL 系泊与数据配比护栏（v2.4 72% 自定义规则过载导致 seen 下滑至 85.14% 被自动拦截）
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-6 h-[270px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dev188} layout="vertical" margin={{ top: 4, right: 20, left: 20, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" horizontal={false} />
                <XAxis type="number" domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={150} tick={{ fontSize: 11, fill: '#374151' }} />
                <Tooltip contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="overall" name="总准确率 (%)" radius={[0, 4, 4, 0]} maxBarSize={14}>
                  {dev188.map((d: any) => (
                    <Cell
                      key={d.name}
                      fill={
                        d.name.includes('★')
                          ? '#E54D2E'
                          : d.name.includes('Token-Sum')
                            ? '#DC2626'
                            : d.name.includes('v2.4')
                              ? '#D97706'
                              : '#2563EB'
                      }
                    />
                  ))}
                </Bar>
                <Bar dataKey="unseen" name="留出新规则 (%)" fill="#059669" radius={[0, 4, 4, 0]} maxBarSize={14} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="lg:col-span-6 overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-2 font-medium">消融配置 (188 题)</th>
                  <th className="py-2 px-1.5 font-medium text-right">总计</th>
                  <th className="py-2 px-1.5 font-medium text-right">已见</th>
                  <th className="py-2 px-1.5 font-medium text-right">未见</th>
                  <th className="py-2 pl-2 font-medium">结论</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dev188.map((r: any) => (
                  <tr key={r.name} className={r.name.includes('★') ? 'bg-orange-50/70 font-semibold' : ''}>
                    <td className="py-2 pr-2 text-slate-900">{r.name}</td>
                    <td className="py-2 px-1.5 text-right font-mono">{r.overall.toFixed(1)}%</td>
                    <td className="py-2 px-1.5 text-right font-mono">{r.seen.toFixed(1)}%</td>
                    <td className="py-2 px-1.5 text-right font-mono text-emerald-700">{r.unseen.toFixed(1)}%</td>
                    <td className="py-2 pl-2 text-[11px] text-slate-500 font-normal">{r.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 3. Pure-Text 2x2 Attribution & E5 Dual-Modal Compatibility */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 card-elevated rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              消融三：纯文本 {'{4B, 9B} × {v2.2, v2.3}'} 2×2 规模与数据双因素归因
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-2 font-medium">模型 × 数据</th>
                  <th className="py-2 px-2 font-medium text-right">大车 Greedy</th>
                  <th className="py-2 px-2 font-medium text-right">abdev60 BoN@4</th>
                  <th className="py-2 px-2 font-medium text-right">未见轨迹 mc%</th>
                  <th className="py-2 pl-2 font-medium text-right">主动 assert 率</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {t2x2.map((r: any) => (
                  <tr key={r.model} className={r.model.includes('★') ? 'bg-blue-50/70 font-semibold' : ''}>
                    <td className="py-2.5 pr-2 text-slate-900">{r.model}</td>
                    <td className="py-2.5 px-2 text-right font-mono">{r.greedy_large.toFixed(1)}%</td>
                    <td className="py-2.5 px-2 text-right font-mono">
                      {r.bon4_abdev60 != null ? `${r.bon4_abdev60.toFixed(1)}%` : '—'}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono text-emerald-700">{r.unseen_mc_rate.toFixed(1)}%</td>
                    <td className="py-2.5 pl-2 text-right font-mono">{r.assert_rate.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            4B 在无提示未见题上无论怎么采样真实一致率均为 <strong>0/160 (0.0%)</strong>；升至 9B 打破零天花板（7.5%），叠加 v2.3 匿名多样规则与 4 件单价 assert 后再翻 <strong>2.67×</strong> 至 <strong>20.0%</strong>，为 Phase 4 GRPO 创造了 100% 可学信号。
          </p>
        </div>

        <div className="lg:col-span-5 card-elevated rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-900">消融四：E5 单一多模态 LoRA 双模态兼容修复</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              v1 纯多模态 LoRA（0% 文本回放）测试旧纯文本协议时，因无图首轮触发模态坍缩与 <code className="px-1 bg-slate-100 rounded">4096</code> 截断跌至 <strong>0.00%</strong>。v2.3 混入 <strong>13% 零泄露纯文本回放</strong>并放开 <code className="px-1 bg-slate-100 rounded">8192</code> 上限后，<strong>同一份多模态 LoRA 权重</strong>实现双模态统一承接：
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 tabular-nums">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="text-[11px] text-slate-500">v1 纯 MM LoRA (E5)</div>
              <div className="text-2xl font-bold text-slate-400 mt-0.5">0.00%</div>
              <div className="text-[10px] text-slate-500 mt-1">0 / 284（227 题首轮截断）</div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
              <div className="text-[11px] text-emerald-800 font-medium">v2.3 单权重 E5 ★</div>
              <div className="text-2xl font-bold text-emerald-700 mt-0.5">{e5.v23_e5_overall.toFixed(2)}%</div>
              <div className="text-[10px] text-emerald-700 mt-1">
                已见 {e5.v23_e5_seen}% · p={e5.mcnemar_p}
              </div>
            </div>
          </div>

          <div className="text-[11px] text-slate-500 bg-[#FAFAF8] p-3 rounded-xl border border-slate-200/70">
            生产部署亦支持 <strong>vLLM Multi-LoRA Serving</strong>：共享同一份 Qwen3.5-9B 基座，按请求是否带图路由至纯文本 94.0% LoRA 或多模态 v2.5 系统（仅多占 222MB 显存）。
          </div>
        </div>
      </div>
    </div>
  );
};
