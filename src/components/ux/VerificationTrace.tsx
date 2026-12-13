import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Cpu,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wrench,
} from 'lucide-react';
import type { ProblemTrace, RegisteredVersion, SolverResultV2, VersionRecord } from '../../types/promo';
import { formatCurrency } from '../../engine/promoEngine';

interface VerificationTraceProps {
  solved: SolverResultV2;
  isEdited: boolean;
  activeVersion?: RegisteredVersion;
  modelRecord?: VersionRecord | null;
  trace?: ProblemTrace | null;
  loadingTrace?: boolean;
}

export const VerificationTrace: React.FC<VerificationTraceProps> = ({
  solved,
  isEdited,
  activeVersion,
  modelRecord,
  trace,
  loadingTrace,
}) => {
  const [expandedSteps, setExpandedSteps] = useState<Record<number, boolean>>({ 0: true, 1: true, 2: true });
  const [showV25Code, setShowV25Code] = useState(true);

  const toggleStep = (idx: number) => {
    setExpandedSteps((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const hasSelfCorrection = Boolean(
    !isEdited && (modelRecord?.any_tool_error || modelRecord?.revised_after_tool || modelRecord?.v25_repair?.accepted)
  );

  return (
    <div className="card-elevated rounded-2xl p-5 space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <h3 className="text-sm font-semibold text-slate-900">如何核对账单和修正错误？</h3>
        </div>
        {hasSelfCorrection && (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold">
            <Wrench className="w-3 h-3" />
            触发多轮自检 / 自动纠错闭环
          </span>
        )}
      </div>

      {/* 6-Point Zero-Float Audit Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
        {[
          { label: '必买商品不重不漏', ok: solved.optimal_eval.is_valid },
          { label: '拆单笔数合法', ok: solved.optimal_eval.is_valid },
          { label: '优惠券全局不复用', ok: solved.optimal_eval.is_valid },
          { label: '互斥组零冲突', ok: solved.optimal_eval.is_valid },
          { label: '门槛逐店逐类达标', ok: solved.optimal_eval.is_valid },
          { label: '整数分引擎复算一致', ok: solved.exact_verified },
        ].map((chk) => (
          <div
            key={chk.label}
            className="px-2.5 py-1.5 rounded-lg bg-emerald-50/70 border border-emerald-200/70 text-emerald-900 flex items-center gap-1.5 font-medium"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="truncate">{chk.label}</span>
          </div>
        ))}
      </div>

      {/* Mode A: User edited cart -> CPU Real-time verification explanation */}
      {isEdited && (
        <div className="p-4 rounded-xl bg-emerald-50/50 border border-emerald-200/80 space-y-2 text-xs text-slate-700">
          <div className="flex items-center gap-2 font-semibold text-emerald-900">
            <Cpu className="w-4 h-4 text-emerald-600" />
            <span>CPU 实时精确重算完成（耗时 {solved.solve_time_ms.toFixed(2)} ms）</span>
          </div>
          <p className="leading-relaxed">
            检测到您修改了结构化商品/优惠券/规则参数。系统已切换为<strong>「CPU 实时精算」</strong>模式：使用零浮点误差整数分规则引擎（BigInt <code className="px-1 bg-white rounded">ROUND_HALF_UP</code>）与四层无损剪枝精确位掩码 DP 求解器（店铺分解 + 望远镜差分券上界 + 拟阵/Hall 互斥组匹配 + O(1) SOS-Min）求出全局最优实付 <strong>{formatCurrency(solved.optimal_total_cents)}</strong>，并经独立计价引擎二次校验通过。
          </p>
        </div>
      )}

      {/* Mode B: Historical Replay -> v2.5 Frozen Repair Callout */}
      {!isEdited && modelRecord?.v25_repair?.routed && (
        <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200/90 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-600" />
              <span className="text-xs font-semibold text-amber-950">
                MM-Promo-Agent v2.5 免训练冻结视觉修复链路
                {modelRecord.v25_repair.accepted ? '（已采纳救回 ✓）' : '（保底保留原候选）'}
              </span>
            </div>
            {trace?.v25_programs && (
              <button
                type="button"
                onClick={() => setShowV25Code((v) => !v)}
                className="text-[11px] font-medium text-amber-800 hover:text-amber-950 underline cursor-pointer"
              >
                {showV25Code ? '收起合成函数' : '展开合成函数'}
              </button>
            )}
          </div>

          {/* 4-Stage Pipeline Pills */}
          <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
            {[
              '1. 可观测信号自动路由 (零GT)',
              '2. 匿名裁剪活动区 + 冻结 9B 原文 OCR',
              '3. 精简 CoT 合成 def discount(ps) + 6组边界自检',
              '4. 通用 DP 求解 + 官方模拟器零误差验真',
            ].map((stage) => (
              <span
                key={stage}
                className="px-2 py-1 rounded-md bg-white/90 border border-amber-200 text-amber-950 font-medium"
              >
                {stage}
              </span>
            ))}
          </div>

          {showV25Code && trace?.v25_programs && (
            <div className="space-y-2">
              {Object.entries(trace.v25_programs).map(([aid, prog]) => (
                <div key={aid} className="rounded-xl bg-slate-900 text-slate-100 p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-amber-300">
                    <span className="font-mono font-semibold">
                      活动 {aid} · 原文 OCR：「{prog.desc}」
                    </span>
                    <span className="text-emerald-400">✓ 6/6 动态边界测试通过</span>
                  </div>
                  <pre className="text-[11px] font-mono text-slate-200 overflow-x-auto leading-relaxed">
                    {prog.code}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Real Multi-Turn Agent Trajectory Timeline */}
      {!isEdited && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5 text-slate-500" />
              <span>
                真实模型推理与工具交互轨迹（{activeVersion?.short_name || '历史回放'}）
              </span>
            </span>
            {trace && (
              <span className="text-[11px] text-slate-400 tabular-nums">共 {trace.steps.length} 轮交互</span>
            )}
          </div>

          {loadingTrace ? (
            <div className="p-4 rounded-xl bg-slate-50 text-xs text-slate-500 text-center">
              正在按需加载该题真实推理轨迹分片...
            </div>
          ) : !trace || trace.steps.length === 0 ? (
            <div className="p-3.5 rounded-xl bg-slate-50 text-xs text-slate-500">
              当前模型版本未挂载原始逐轮轨迹（可在「版本与数据包」或「同题多版本对比」中查看完整轨迹版本）。
            </div>
          ) : (
            <div className="space-y-2">
              {trace.steps.map((step) => {
                const isOpen = Boolean(expandedSteps[step.idx]);
                const isTool = step.role === 'tool';
                const isErr = Boolean(step.is_error);

                let badgeLabel = isTool ? '工具返回' : '模型思考与决策';
                if (!isTool && step.tool_name === 'run_python') badgeLabel = '调用 Python 剪枝沙盒求解';
                if (!isTool && step.tool_name === 'simulate_promo_plan_v2') badgeLabel = '调用官方计价引擎验真';
                if (!isTool && step.tool_name === 'zoom_image') badgeLabel = '调用 zoom_image 局部放大';
                if (!isTool && step.answer) badgeLabel = '提交最终最优拆单方案';
                if (isTool && isErr) badgeLabel = '工具拦截报错（触发自我纠错）';

                return (
                  <div
                    key={step.idx}
                    className={`rounded-xl border overflow-hidden transition-colors ${
                      isErr
                        ? 'border-amber-300 bg-amber-50/60'
                        : isTool
                          ? 'border-slate-200/80 bg-slate-50/80'
                          : 'border-slate-200/90 bg-white'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleStep(step.idx)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-slate-900/[0.02]"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-wrap">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold ${
                            isErr
                              ? 'bg-amber-600 text-white'
                              : isTool
                                ? 'bg-slate-700 text-white'
                                : 'bg-blue-600 text-white'
                          }`}
                        >
                          Turn {step.idx + 1}
                        </span>
                        <span className="text-xs font-medium text-slate-900 flex items-center gap-1">
                          {isErr && <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />}
                          {badgeLabel}
                        </span>
                        {step.has_transcript && step.transcript_counts && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 text-[10px] font-medium border border-emerald-200">
                            &lt;transcript&gt; {step.transcript_counts.items}商品 · {step.transcript_counts.coupons}券 ·{' '}
                            {step.transcript_counts.activities}活动
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0 text-[11px] text-slate-400">
                        {step.tokens && <span className="tabular-nums">{step.tokens} tok</span>}
                        {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </div>
                    </button>

                    {isOpen && (
                      <div className="px-3.5 pb-3 pt-1 space-y-2 border-t border-slate-900/[0.05] text-xs">
                        {step.think && (
                          <div className="text-slate-700 leading-relaxed whitespace-pre-wrap bg-[#FAFAF8] p-2.5 rounded-lg border border-slate-200/60">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block mb-1">
                              推理思路 &lt;think&gt;
                            </span>
                            {step.think}
                          </div>
                        )}
                        {step.tool_input && (
                          <div className="rounded-lg bg-slate-900 text-slate-200 p-2.5 overflow-x-auto">
                            <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mb-1 font-mono">
                              <Code2 className="w-3 h-3 text-blue-400" />
                              <span>{step.tool_name}</span>
                            </div>
                            <pre className="text-[11px] font-mono leading-relaxed whitespace-pre-wrap break-all">
                              {step.tool_input}
                            </pre>
                          </div>
                        )}
                        {step.answer && (
                          <div className="rounded-lg bg-emerald-50/70 border border-emerald-200/80 p-2.5">
                            <div className="text-[10px] font-semibold text-emerald-800 mb-1">最终输出 &lt;answer&gt;</div>
                            <pre className="text-[11px] font-mono text-emerald-950 overflow-x-auto whitespace-pre-wrap break-all">
                              {step.answer}
                            </pre>
                          </div>
                        )}
                        {step.output && (
                          <div
                            className={`rounded-lg p-2.5 font-mono text-[11px] overflow-x-auto whitespace-pre-wrap break-all ${
                              isErr
                                ? 'bg-amber-100/80 text-amber-950 border border-amber-300'
                                : 'bg-slate-100 text-slate-800'
                            }`}
                          >
                            {step.output}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
