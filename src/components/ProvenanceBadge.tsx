import React from 'react';
import { Cpu, History, Radio } from 'lucide-react';
import type { ProvenanceMode } from '../types/promo';

interface ProvenanceBadgeProps {
  mode: ProvenanceMode;
  detail?: string;
  size?: 'sm' | 'md';
}

export const ProvenanceBadge: React.FC<ProvenanceBadgeProps> = ({ mode, detail, size = 'sm' }) => {
  const pad = size === 'md' ? 'px-3 py-1 text-xs' : 'px-2.5 py-0.5 text-[11px]';

  if (mode === 'HISTORICAL_REPLAY') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full font-medium tracking-tight border border-blue-200/80 bg-blue-50/90 text-blue-800 ${pad}`}
        title="数据源自真实离线评测日志与推理轨迹回放，非模拟伪造"
      >
        <History className="w-3.5 h-3.5 shrink-0 text-blue-600" />
        <span>真实历史回放</span>
        {detail && <span className="text-blue-600/80 font-normal">· {detail}</span>}
      </span>
    );
  }

  if (mode === 'CPU_REALTIME') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full font-medium tracking-tight border border-emerald-200/90 bg-emerald-50/90 text-emerald-800 ${pad}`}
        title="基于整数分零误差计价引擎 + 四层无损剪枝精确位掩码 DP 求解器在 CPU 上实时重算"
      >
        <Cpu className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
        <span>CPU 实时精算</span>
        {detail && <span className="text-emerald-700/80 font-mono font-normal">· {detail}</span>}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-medium tracking-tight border border-amber-200/90 bg-amber-50/90 text-amber-800 ${pad}`}
      title="第一版无需 GPU 托管；已预留标准 vLLM Multi-LoRA / OpenAI 兼容实时模型推理接口"
    >
      <Radio className="w-3.5 h-3.5 shrink-0 text-amber-600" />
      <span>模型实时推理（预留接口）</span>
      {detail && <span className="text-amber-700/80 font-normal">· {detail}</span>}
    </span>
  );
};
