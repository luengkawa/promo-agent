import React, { useState } from 'react';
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
import { Eye, FlipHorizontal, ShieldCheck, Sparkles } from 'lucide-react';
import { formatCurrency } from '../../engine/promoEngine';

interface VisualAttributionTabProps {
  metrics: any;
  oodCases: any[];
  flipPairs: any[];
}

export const VisualAttributionTab: React.FC<VisualAttributionTabProps> = ({
  metrics,
  oodCases,
  flipPairs,
}) => {
  const va = metrics.visual_attribution;
  const [selectedFlipIdx, setSelectedFlipIdx] = useState(0);
  const [selectedOodIdx, setSelectedOodIdx] = useState(0);

  const e0Fields = Object.entries(va.e0_oracle_swap.paired_oracle_swap.top_wrong_fields_in_rescued || {})
    .slice(0, 10)
    .map(([field, count]) => ({ field, count: Number(count) }));

  const flipPair = flipPairs[selectedFlipIdx];
  const oodCase = oodCases[selectedOodIdx];

  return (
    <div className="space-y-6">
      {/* 1. E0 Vision Decoupling (+52.38 pp) & v1 104 Error Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 card-elevated rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Eye className="w-4 h-4 text-[#E54D2E]" />
                <span>E0 视觉感知解耦（Oracle 正确转写替换：+52.38 pp 净视觉缺口）</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                固定冻结 9B Text-SFT 求解器，将零样本 9B Base 读图替换为 Oracle 正确转写：11.90% → 64.29%（单靠修视觉救回 89/168 题，McNemar p &lt; 10⁻²⁴）
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-xs tabular-nums">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="text-[11px] text-slate-500">9B Base 零样本读图</div>
              <div className="text-xl font-bold text-slate-800 mt-0.5">11.90%</div>
              <div className="text-[10px] text-slate-500">20 / 168 (全字段一致仅 8.3%)</div>
            </div>
            <div className="p-3 rounded-xl bg-blue-50 border border-blue-200/80">
              <div className="text-[11px] text-blue-700 font-medium">Oracle 正确转写替换</div>
              <div className="text-xl font-bold text-blue-900 mt-0.5">64.29%</div>
              <div className="text-[10px] text-blue-700">108 / 168 (+89 救回 / -1)</div>
            </div>
            <div className="p-3 rounded-xl bg-[#FEF2F0] border border-[#E54D2E]/25">
              <div className="text-[11px] text-[#B9381E] font-medium">净视觉瓶颈</div>
              <div className="text-xl font-bold text-[#E54D2E] mt-0.5">+52.38 pp</div>
              <div className="text-[10px] text-[#B9381E]">p &lt; 10⁻²⁴ 极显著</div>
            </div>
          </div>

          <div>
            <div className="text-[11px] font-medium text-slate-500 mb-2">
              被救回 89 题中高频错漏视觉字段 Top-10（定位后训练优化靶点）
            </div>
            <div className="h-[210px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={e0Fields} layout="vertical" margin={{ top: 2, right: 20, left: 20, bottom: 2 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 10 }} />
                  <YAxis type="category" dataKey="field" width={125} tick={{ fontSize: 10, fill: '#374151' }} />
                  <Tooltip contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                  <Bar dataKey="count" name="错误字段数" fill="#2563EB" radius={[0, 4, 4, 0]} maxBarSize={14} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* v1 104 Error Root Cause Breakdown + v2.5 Remaining 9 Errors */}
        <div className="lg:col-span-5 card-elevated rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">错题精确归因演进（v1 错 104 题 → v2.5 仅剩 9 题）</h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              用精确求解器直接求解模型自提 <code className="px-1 bg-slate-100 rounded">&lt;transcript&gt;</code>，将视觉误读与规则建模失误严格剥离：v1 转写全对时正确率已达 <strong>95.0%</strong>，104 错题中 <strong>55% 卡在未见规则写不成结构</strong>（直接催生 v2.3 在线代码合成与 v2.5 冻结修复）。
            </p>

            <div className="space-y-2">
              {va.v1_104_error_breakdown.map((b: any) => (
                <div key={b.category} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-700 font-medium">{b.category}</span>
                    <span className="font-mono text-slate-900 tabular-nums">
                      {b.count} 题 ({b.pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      style={{ width: `${b.pct}%`, backgroundColor: b.color }}
                      className="h-full rounded-full"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80 space-y-1.5 text-xs">
            <div className="font-semibold text-emerald-950 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
              <span>v2.5 R3 最终 275/284（仅剩 9 道错题精确归因）</span>
            </div>
            <ul className="space-y-1 text-[11px] text-slate-700 list-disc pl-4">
              {va.v25_remaining_9_errors.map((e: any) => (
                <li key={e.category}>
                  <strong>{e.count} 题</strong>：{e.category}
                </li>
              ))}
            </ul>
            <div className="text-[11px] text-emerald-800 font-medium pt-1">
              → 在全部 38 道被路由且购物车/券 OCR 无误的未见规则错题上，实现 <strong>38/38 (100.0%)</strong> 精确救回！
            </div>
          </div>
        </div>
      </div>

      {/* 2. E1 Matched Vision Budget & E1+ Blank Counterfactual */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="card-elevated rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">E1 同视觉 Token 预算消融（全局高清 vs 主图降清+放大）</h3>
          <p className="text-xs text-slate-500 leading-relaxed">
            主图从 1024² 降至 768² 后，单品价格 OCR 仅降 2.4 pp（98.1% → 95.7%），但在 10 件商品上串联累积为 0.957¹⁰ ≈ 64% vs 0.981¹⁰ ≈ 83%（McNemar p=0.0003）；但 <code className="px-1 bg-slate-100 rounded">agent_zoom</code> 获得最高加权关键感知 <strong>94.0%</strong> 且放大命中率达 <strong>95.54%</strong>。
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-2 font-medium">分辨率臂 (Dev-168)</th>
                  <th className="py-2 px-1.5 text-right font-medium">strict_opt</th>
                  <th className="py-2 px-1.5 text-right font-medium">加权感知</th>
                  <th className="py-2 px-1.5 text-right font-medium">单品价格</th>
                  <th className="py-2 pl-1.5 text-right font-medium">放大命中</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {va.e1_matched_budget.map((r: any) => (
                  <tr key={r.arm} className={r.arm.includes('no_zoom') ? 'bg-blue-50/50 font-semibold' : ''}>
                    <td className="py-2 pr-2 text-slate-900 font-mono text-[11px]">{r.arm}</td>
                    <td className="py-2 px-1.5 text-right font-mono text-[#E54D2E]">{r.strict_opt.toFixed(2)}%</td>
                    <td className="py-2 px-1.5 text-right font-mono">{r.weighted_perc.toFixed(2)}%</td>
                    <td className="py-2 px-1.5 text-right font-mono">{r.item_price.toFixed(1)}%</td>
                    <td className="py-2 pl-1.5 text-right font-mono">{r.zoom_hit ? `${r.zoom_hit}%` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card-elevated rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">E1+ 因果观察反事实重放（放大图置白 → 骤降 -33.80 pp）</h3>
          <p className="text-xs text-slate-500 leading-relaxed">
            冻结放大前全部对话历史，仅将 <code className="px-1 bg-slate-100 rounded">zoom_image</code> 返回的局部清晰图替换为 <code className="px-1 bg-slate-100 rounded">lowres</code> 或纯白 <code className="px-1 bg-slate-100 rounded">blank</code> 图继续生成，因果验证模型真实看图决策而非靠先验猜题：
          </p>
          <div className="h-[180px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={va.e1_counterfactual} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                <YAxis domain={[0, 70]} unit="%" tick={{ fontSize: 10 }} />
                <Tooltip contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="orig" name="原始放大图 (%)" fill="#2563EB" radius={[4, 4, 0, 0]} maxBarSize={26} />
                <Bar dataKey="cf" name="反事实替换后 (%)" fill="#E54D2E" radius={[4, 4, 0, 0]} maxBarSize={26} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 3. Interactive 40 Counterfactual Flip Pairs A/B Showcase */}
      {flipPairs.length > 0 && flipPair && (
        <div className="card-elevated rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <FlipHorizontal className="w-4 h-4 text-emerald-600" />
                <span>40 组单字段视觉反事实翻转对（防真值旁路泄露铁证）</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                v2.3 实测：<strong>转写翻转率 100.0% (40/40)</strong> · <strong>双题皆优联合一致率 60.0% (24/40)</strong> ·{' '}
                <strong className="text-emerald-700">旁路作弊嫌疑 0 / 40 (0.0%)</strong>
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {flipPairs.map((fp, idx) => (
                <button
                  key={fp.pair_id}
                  type="button"
                  onClick={() => setSelectedFlipIdx(idx)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-medium cursor-pointer transition-colors ${
                    idx === selectedFlipIdx
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {fp.pair_id.replace('FLIP_', '')}
                </button>
              ))}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80 text-xs text-emerald-950 flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                当前题对 <strong className="font-mono">{flipPair.pair_id}</strong> · 改动字段类型：
                <strong className="font-mono mx-1">{flipPair.flip_type}</strong>
                {flipPair.flip_meta?.desc ? `（${flipPair.flip_meta.desc}）` : ''}
              </span>
            </div>
            <span className="font-mono text-[11px] text-emerald-800">
              最优实付翻转：{formatCurrency(flipPair.side_a.optimal_total_cents)} ↔{' '}
              {formatCurrency(flipPair.side_b.optimal_total_cents)}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { tag: '变体 A（原图）', side: flipPair.side_a },
              { tag: '变体 B（单字段翻转图）', side: flipPair.side_b },
            ].map(({ tag, side }) => (
              <div key={side.problem_id} className="rounded-xl border border-slate-200/90 bg-[#FAFAF8] p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900">
                    {tag} · <span className="font-mono text-slate-500">{side.problem_id}</span>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-medium tabular-nums ${
                      side.v23_strict_opt
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    v2.3 实付 {side.v23_engine_cents ? formatCurrency(side.v23_engine_cents) : '—'}{' '}
                    {side.v23_strict_opt ? '✓ 最优' : '次优'}
                  </span>
                </div>
                <div className="max-h-[340px] overflow-y-auto rounded-lg border border-slate-200 bg-white">
                  <img src={side.image_url} alt={side.problem_id} className="w-full h-auto block" loading="lazy" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. Visual OOD-120 (theme_c reverse layout + degradation) Showcase */}
      {oodCases.length > 0 && oodCase && (
        <div className="card-elevated rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Visual OOD-120：保留反排版式 theme_c + 三类画质退化实测
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                v2.3 总体提升至 <strong>65.83%</strong>（已见规则高达 <strong>83.70%</strong>）；最强干扰「顶部伪造广告条」子集从 v1 41.9% 跃升至 <strong>51.61% (+9.7 pp)</strong>
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {oodCases.slice(0, 6).map((oc, idx) => (
                <button
                  key={oc.problem_id}
                  type="button"
                  onClick={() => setSelectedOodIdx(idx)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                    idx === selectedOodIdx
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {oc.ood_ops[0]?.replace('distractor_banner', '伪造广告条').replace('blur_0.80', '模糊').replace('downscale_0.76', '降采样')} #{idx + 1}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {oodCase.orig_image_url && (
              <div className="rounded-xl border border-slate-200 bg-[#FAFAF8] p-3 space-y-2">
                <div className="text-xs font-semibold text-slate-700">
                  同源同分布原图 ({oodCase.orig_problem_id})
                </div>
                <div className="max-h-[340px] overflow-y-auto rounded-lg border border-slate-200 bg-white">
                  <img src={oodCase.orig_image_url} alt="原图" className="w-full h-auto block" loading="lazy" />
                </div>
              </div>
            )}
            <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900">
                  OOD 反向版式 theme_c（{oodCase.ood_ops.join(' + ')}）
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                    oodCase.v23_strict_opt ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  v2.3 {oodCase.v23_strict_opt ? '✓ 精准通过' : '未命中'} · v1 {oodCase.v1_strict_opt ? '✓' : '✗'}
                </span>
              </div>
              <div className="max-h-[340px] overflow-y-auto rounded-lg border border-amber-200/80 bg-white">
                <img src={oodCase.image_url} alt={oodCase.problem_id} className="w-full h-auto block" loading="lazy" />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
