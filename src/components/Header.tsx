import React from 'react';
import { FlaskConical, Layers, Plug, ShoppingBag } from 'lucide-react';
import type { RegisteredVersion } from '../types/promo';
import type { LiveInferenceConfig } from '../services/liveInferenceAdapter';

interface HeaderProps {
  mode: 'ux' | 'research';
  onModeChange: (m: 'ux' | 'research') => void;
  activeTextVersion?: RegisteredVersion;
  activeMmVersion?: RegisteredVersion;
  liveConfig: LiveInferenceConfig;
  onOpenRegistry: () => void;
  onOpenLiveConfig: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  mode,
  onModeChange,
  activeTextVersion,
  activeMmVersion,
  liveConfig,
  onOpenRegistry,
  onOpenLiveConfig,
}) => {
  return (
    <header className="sticky top-0 z-40 bg-[#F8F8F6]/88 backdrop-blur-md border-b border-slate-900/[0.07]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        {/* Brand */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#111827] flex items-center justify-center shrink-0 shadow-sm">
            <svg viewBox="0 0 32 32" className="w-5 h-5" fill="none">
              <path
                d="M7.5 10h17l-2.1 10.5a2.2 2.2 0 0 1-2.2 1.8H11.8a2.2 2.2 0 0 1-2.2-1.8L7.5 10Z"
                stroke="#FFFFFF"
                strokeWidth="2.1"
                strokeLinejoin="round"
              />
              <path
                d="M12.5 15.8l2.4 2.4 4.8-4.8"
                stroke="#FF5A36"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[14px] sm:text-[15px] tracking-tight text-slate-900 whitespace-nowrap">
                Promo-Agent
              </span>
              <span className="hidden md:inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-900/[0.06] text-slate-600 whitespace-nowrap">
                智能购物决策系统
              </span>
            </div>
            {mode === 'research' && (
              <p className="hidden lg:block text-[11px] text-slate-500 truncate tabular-nums">
                纯文本 {activeTextVersion ? `${(activeTextVersion.summary.strict_opt * 100).toFixed(1)}%` : '94.0%'} · 多模态{' '}
                {activeMmVersion ? `${(activeMmVersion.summary.strict_opt * 100).toFixed(2)}%` : '96.83%'}
              </p>
            )}
          </div>
        </div>

        {/* Center Segmented Mode Switcher */}
        <nav
          aria-label="主模式切换"
          className="inline-flex items-center p-1 rounded-xl bg-slate-900/[0.05] border border-slate-900/[0.06] shrink-0"
        >
          <button
            type="button"
            onClick={() => onModeChange('ux')}
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-4 py-1.5 rounded-lg text-xs sm:text-[13px] font-medium whitespace-nowrap transition-all cursor-pointer ${
              mode === 'ux'
                ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-900/[0.06]'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShoppingBag className={`w-3.5 h-3.5 shrink-0 ${mode === 'ux' ? 'text-[#E54D2E]' : 'text-slate-400'}`} />
            <span className="sm:hidden">体验</span>
            <span className="hidden sm:inline">用户体验模式</span>
          </button>
          <button
            type="button"
            onClick={() => onModeChange('research')}
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-4 py-1.5 rounded-lg text-xs sm:text-[13px] font-medium whitespace-nowrap transition-all cursor-pointer ${
              mode === 'research'
                ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-900/[0.06]'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FlaskConical className={`w-3.5 h-3.5 shrink-0 ${mode === 'research' ? 'text-blue-600' : 'text-slate-400'}`} />
            <span className="sm:hidden">研究</span>
            <span className="hidden sm:inline">算法研究模式</span>
          </button>
        </nav>

        {/* Right Actions: Model Registry & Reserved Live Inference */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenRegistry}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 bg-white border border-slate-900/[0.09] hover:bg-slate-50 transition-colors cursor-pointer"
            title="管理纯文本/多模态模型版本数据包或导入新训练结果"
          >
            <Layers className="w-3.5 h-3.5 text-slate-500" />
            <span className="hidden sm:inline">版本与数据包</span>
          </button>

          <button
            type="button"
            onClick={onOpenLiveConfig}
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              liveConfig.enabled && liveConfig.endpointUrl
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                : 'bg-white text-slate-700 border-slate-900/[0.09] hover:bg-slate-50'
            }`}
            title="配置未来实时 GPU / vLLM Multi-LoRA 模型推理接入接口"
          >
            <Plug className={`w-3.5 h-3.5 ${liveConfig.enabled ? 'text-emerald-600' : 'text-amber-600'}`} />
            <span className="hidden md:inline">
              {liveConfig.enabled && liveConfig.endpointUrl ? '实时推理已接入' : '实时推理接口'}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
};
