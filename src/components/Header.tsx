import React from 'react';
import { Settings2 } from 'lucide-react';
import type { RegisteredVersion } from '../types/promo';
import type { LiveInferenceConfig } from '../services/liveInferenceAdapter';

interface HeaderProps {
  mode: 'home' | 'ux' | 'research';
  onModeChange: (m: 'home' | 'ux' | 'research') => void;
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
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-2 py-2 sm:py-3">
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
                AI 购物省钱助手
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

        <nav aria-label="页面导航" className="flex order-last sm:order-none w-full sm:w-auto justify-center gap-1">
          {([['home', '项目介绍'], ['ux', '案例演示'], ['research', '模型训练与评测']] as const).map(([id, label]) => (
            <button key={id} aria-current={mode === id ? 'page' : undefined}
              onClick={() => onModeChange(id)}
              className={`cursor-pointer rounded-lg px-2 sm:px-3 py-2 text-[13px] font-medium ${mode === id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
              {label}
            </button>
          ))}
        </nav>
        <details className="relative" onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
        }} onKeyDown={event => {
          if (event.key === 'Escape') event.currentTarget.open = false;
        }}>
          <summary className="flex items-center gap-2 cursor-pointer text-xs text-slate-600 p-2 list-none">
            <Settings2 size={16}/>高级设置
          </summary>
          <div className="absolute right-0 top-full bg-white shadow-lg rounded-xl border border-slate-200 p-2 grid w-44 text-sm"
            onClick={event => event.currentTarget.closest('details')?.removeAttribute('open')}>
            <button className="text-left p-3 hover:bg-slate-50 cursor-pointer" onClick={onOpenRegistry}>版本与数据包</button>
            <button className="text-left p-3 hover:bg-slate-50 cursor-pointer" onClick={onOpenLiveConfig}>
              {liveConfig.enabled ? '实时推理配置' : '实时推理接口'}
            </button>
          </div>
        </details>
      </div>
    </header>
  );
};
