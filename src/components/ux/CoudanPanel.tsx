import React from 'react';
import { CheckCircle2, PlusCircle, Sparkles, XCircle } from 'lucide-react';
import type { CoudanSuggestion, ItemV2 } from '../../types/promo';
import { formatYuan } from '../../engine/promoEngine';

interface CoudanPanelProps {
  suggestions: CoudanSuggestion[];
  onApplyVirtualItem: (item: ItemV2) => void;
}

export const CoudanPanel: React.FC<CoudanPanelProps> = ({ suggestions, onApplyVirtualItem }) => {
  return (
    <div className="card-elevated rounded-2xl p-5 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#E54D2E]" />
          <h3 className="text-sm font-semibold text-slate-900">智能凑单建议</h3>
        </div>
        <span className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-full font-medium">
          CPU 精确反事实核算
        </span>
      </div>

      {suggestions.length === 0 ? (
        <div className="p-3.5 rounded-xl bg-[#FAFAF8] border border-slate-200/70 text-xs text-slate-600 leading-relaxed">
          当前最优拆单方案已充分吃满所有可触达的店铺券、包邮门槛与跨店满减档位，无需额外凑单即可达到全局最低实付。
        </div>
      ) : (
        <div className="space-y-2.5">
          {suggestions.map((s) => (
            <div
              key={s.id}
              className={`p-3.5 rounded-xl border transition-all ${
                s.recommended
                  ? 'bg-[#FEF7F5] border-[#E54D2E]/25'
                  : 'bg-[#FAFAF8] border-slate-200/80'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  {s.recommended ? (
                    <CheckCircle2 className="w-4 h-4 text-[#E54D2E] shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-slate-900">{s.title}</span>
                      {s.recommended && s.net_saving_cents > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-[#E54D2E] text-white text-[11px] font-semibold tabular-nums">
                          净省 ¥{formatYuan(s.net_saving_cents)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{s.description}</p>
                  </div>
                </div>

                {s.virtual_item && (
                  <button
                    type="button"
                    onClick={() => onApplyVirtualItem(s.virtual_item!)}
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] font-medium hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    <span>一键加购试算</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
