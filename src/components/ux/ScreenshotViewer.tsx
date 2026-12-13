import React, { useState } from 'react';
import { Eye, EyeOff, Maximize2, ScanSearch, Sparkles, X } from 'lucide-react';
import type { BenchmarkProblem, VersionRecord } from '../../types/promo';

interface ScreenshotViewerProps {
  problem: BenchmarkProblem;
  displayImageUrl: string;
  oodOps?: string[];
  modelRecord?: VersionRecord | null;
  isEdited: boolean;
}

const REGION_META: Record<string, { label: string; color: string; bg: string }> = {
  promo_header: { label: '跨店满减 / 支付横幅', color: '#E54D2E', bg: 'rgba(229, 77, 46, 0.10)' },
  cart_panel: { label: '购物车商品清单', color: '#2563EB', bg: 'rgba(37, 99, 235, 0.06)' },
  activities_panel: { label: '店铺件数类活动区', color: '#D97706', bg: 'rgba(217, 119, 6, 0.14)' },
  coupons_panel: { label: '可用店铺优惠券区', color: '#059669', bg: 'rgba(5, 150, 105, 0.10)' },
};

export const ScreenshotViewer: React.FC<ScreenshotViewerProps> = ({
  problem,
  displayImageUrl,
  oodOps,
  modelRecord,
  isEdited,
}) => {
  const [showOverlay, setShowOverlay] = useState(true);
  const [lightbox, setLightbox] = useState(false);

  const regions = !oodOps && problem.norm_bboxes?.regions ? problem.norm_bboxes.regions : null;
  const isV25Routed = Boolean(modelRecord?.v25_repair?.routed);

  const renderImageWithBoxes = (large: boolean) => (
    <div className={`relative w-full overflow-hidden rounded-xl bg-slate-100 border border-slate-200/80`}>
      <img
        src={displayImageUrl}
        alt={`购物车截图 ${problem.problem_id}`}
        className={`w-full h-auto block select-none ${large ? 'max-h-[82vh] object-contain mx-auto bg-white' : ''}`}
        loading="lazy"
      />
      {showOverlay && regions && !large && (
        <div className="absolute inset-0 pointer-events-none">
          {Object.entries(regions).map(([key, box]) => {
            const meta = REGION_META[key];
            if (!meta || !box || box.length !== 4) return null;
            const [x1, y1, x2, y2] = box;
            const highlightRepair = key === 'activities_panel' && isV25Routed;
            return (
              <div
                key={key}
                style={{
                  left: `${x1 / 10}%`,
                  top: `${y1 / 10}%`,
                  width: `${(x2 - x1) / 10}%`,
                  height: `${(y2 - y1) / 10}%`,
                  borderColor: meta.color,
                  backgroundColor: highlightRepair ? 'rgba(217, 119, 6, 0.22)' : meta.bg,
                }}
                className={`absolute rounded-md border-[1.5px] transition-all ${
                  highlightRepair ? 'border-solid ring-2 ring-amber-400/50' : 'border-dashed'
                }`}
              >
                <span
                  style={{ backgroundColor: meta.color }}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium text-white shadow-xs ${
                    key === 'cart_panel'
                      ? 'absolute right-0 top-0 rounded-bl-md rounded-tr-sm'
                      : 'rounded-br-md rounded-tl-sm'
                  }`}
                >
                  {meta.label}
                  {highlightRepair && ' · v2.5 局部重读'}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div className="card-elevated rounded-2xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <ScanSearch className="w-4 h-4 text-[#E54D2E]" />
          <h3 className="text-sm font-semibold text-slate-900">购物车与优惠券截图感知</h3>
          <span className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-slate-100 text-slate-600">
            {oodOps ? 'theme_c OOD' : problem.theme}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {regions && (
            <button
              type="button"
              onClick={() => setShowOverlay((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                showOverlay
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {showOverlay ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              <span>区域标注</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setLightbox(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 cursor-pointer"
          >
            <Maximize2 className="w-3 h-3" />
            <span>放大原图</span>
          </button>
        </div>
      </div>

      {/* Recognition Telemetry Strip */}
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        {oodOps && oodOps.length > 0 && (
          <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-medium">
            视觉 OOD 退化：{oodOps.join(' + ')}
          </span>
        )}
        {modelRecord?.perc_weighted != null && !isEdited && (
          <span
            className={`px-2 py-0.5 rounded-full font-medium tabular-nums border ${
              modelRecord.perc_exact
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-blue-50 border-blue-200 text-blue-800'
            }`}
          >
            {modelRecord.perc_exact
              ? '全字段 100% 精准识别'
              : `加权关键字段感知 ${(modelRecord.perc_weighted * 100).toFixed(1)}%`}
          </span>
        )}
        {isV25Routed && !isEdited && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-medium">
            <Sparkles className="w-3 h-3" />
            v2.5 活动区局部重读已触发
          </span>
        )}
        {isEdited && (
          <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800">
            下方已修改结构化参数，右侧结果由 CPU 实时重算
          </span>
        )}
      </div>

      <div className="max-h-[460px] overflow-y-auto pr-0.5 rounded-xl">{renderImageWithBoxes(false)}</div>

      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightbox(false)}
        >
          <div
            className="relative max-w-4xl w-full bg-white rounded-2xl p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 px-1">
              <span className="text-xs font-medium text-slate-700">
                高清购物车原图 · {problem.problem_id} ({oodOps ? 'theme_c OOD' : problem.theme})
              </span>
              <button
                type="button"
                onClick={() => setLightbox(false)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderImageWithBoxes(true)}
          </div>
        </div>
      )}
    </div>
  );
};
