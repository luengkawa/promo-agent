import React, { useState } from 'react';
import { Check, Info, Layers, Upload, X } from 'lucide-react';
import type { BenchmarkProblem, RegisteredVersion, RegistryConfig, VersionPack } from '../types/promo';
import { parseImportedVersionFile } from '../services/dataPackService';

interface ModelRegistryDrawerProps {
  open: boolean;
  onClose: () => void;
  registry: RegistryConfig;
  versions: RegisteredVersion[];
  activeTextId: string;
  activeMmId: string;
  onSelectActive: (track: 'text' | 'multimodal', versionId: string) => void;
  problemsMap: Map<string, BenchmarkProblem>;
  onImportVersion: (version: RegisteredVersion, pack: VersionPack, setActive: boolean) => void;
}

export const ModelRegistryDrawer: React.FC<ModelRegistryDrawerProps> = ({
  open,
  onClose,
  registry,
  versions,
  activeTextId,
  activeMmId,
  onSelectActive,
  problemsMap,
  onImportVersion,
}) => {
  const [importTrack, setImportTrack] = useState<'text' | 'multimodal'>('text');
  const [importName, setImportName] = useState('');
  const [importShort, setImportShort] = useState('');
  const [importCond, setImportCond] = useState('本地热插拔导入 · 284 题实验明细');
  const [importSetActive, setImportSetActive] = useState(true);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setImportSuccess(null);
    try {
      const text = await file.text();
      const baseName = file.name.replace(/\.(jsonl|json|txt)$/i, '');
      const vid = `custom_${Date.now()}`;
      const { version, pack } = parseImportedVersionFile(
        text,
        {
          id: vid,
          name: importName.trim() || `导入版本 · ${baseName}`,
          short_name: importShort.trim() || baseName.slice(0, 14),
          track: importTrack,
          eval_condition: importCond.trim() || '本地导入实验明细',
        },
        problemsMap
      );
      onImportVersion(version, pack, importSetActive);
      setImportSuccess(
        `已导入「${version.name}」：共 ${version.summary.n} 题，strict_opt = ${(version.summary.strict_opt * 100).toFixed(2)}%`
      );
      setImportName('');
      setImportShort('');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : '文件解析失败');
    } finally {
      e.target.value = '';
    }
  };

  const renderTrackGroup = (track: 'text' | 'multimodal', title: string) => {
    const activeId = track === 'text' ? activeTextId : activeMmId;
    const list = versions.filter((v) => v.track === track);
    const statusInfo = registry.track_status[track];

    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">{title}</h3>
          <span className="text-[11px] text-slate-500 tabular-nums">{list.length} 个已注册数据包</span>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-600 leading-relaxed flex gap-2">
          <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <span>{statusInfo.notice}</span>
        </div>

        <div className="space-y-2">
          {list.map((v) => {
            const isActive = v.id === activeId;
            return (
              <div
                key={v.id}
                className={`p-3.5 rounded-xl border transition-all ${
                  isActive
                    ? 'bg-white border-slate-900 shadow-xs ring-1 ring-slate-900/10'
                    : 'bg-white/70 border-slate-200/80 hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm text-slate-900">{v.name}</span>
                      {isActive && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-900 text-white">
                          <Check className="w-3 h-3" /> 当前基线
                        </span>
                      )}
                      {v.is_custom_imported && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-100 text-amber-800">
                          本地导入
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-1">{v.eval_condition}</p>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums">
                      <span className="font-semibold text-slate-900">
                        Strict Opt: {(v.summary.strict_opt * 100).toFixed(2)}%{' '}
                        <span className="font-normal text-slate-500">
                          ({v.summary.strict_cnt}/{v.summary.n})
                        </span>
                      </span>
                      <span className="text-slate-600">
                        mc_strict: {(v.summary.mc_strict * 100).toFixed(2)}%
                      </span>
                      <span className="text-slate-600">
                        未见规则: {(v.summary.unseen_strict_opt * 100).toFixed(2)}%
                      </span>
                    </div>
                  </div>
                  {!isActive && (
                    <button
                      type="button"
                      onClick={() => onSelectActive(track, v.id)}
                      className="shrink-0 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"
                    >
                      设为当前基线
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-[2px]">
      <div className="w-full max-w-xl bg-[#F8F8F6] h-full shadow-2xl border-l border-slate-900/10 flex flex-col">
        <div className="px-6 py-4 bg-white border-b border-slate-200/80 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Layers className="w-5 h-5 text-slate-800" />
            <div>
              <h2 className="font-semibold text-base text-slate-900">解耦模型版本与数据包管理</h2>
              <p className="text-xs text-slate-500">
                Schema v{registry.schema_version} · 切换展示基线或热插拔导入新训练实验包，无需修改前端代码
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-7">
          {renderTrackGroup('multimodal', 'MM-Promo-Agent 多模态方向')}
          {renderTrackGroup('text', 'Promo-RLVR 纯文本方向（支持后续新实验包热替换）')}

          {/* Hot-swap local JSONL/JSON importer */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200/90 space-y-3">
            <div className="flex items-center gap-2">
              <Upload className="w-4 h-4 text-[#E54D2E]" />
              <h3 className="text-sm font-semibold text-slate-900">热插拔导入新实验数据包（预览新训练结果）</h3>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              当纯文本新一轮训练完成后，除可使用命令行脚本 <code className="px-1 py-0.5 bg-slate-100 rounded text-slate-700">scripts/register_model_version.py</code> 持久化注册外，也可直接在此上传 <code className="px-1 py-0.5 bg-slate-100 rounded text-slate-700">*_details.jsonl</code> 或标准数据包 <code className="px-1 py-0.5 bg-slate-100 rounded text-slate-700">.json</code> 即时加入对比。
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">归属赛道</label>
                <select
                  value={importTrack}
                  onChange={(e) => setImportTrack(e.target.value as 'text' | 'multimodal')}
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="text">Promo-RLVR 纯文本方向</option>
                  <option value="multimodal">MM-Promo-Agent 多模态方向</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">列简称（如 Text 9B Run-4）</label>
                <input
                  type="text"
                  value={importShort}
                  onChange={(e) => setImportShort(e.target.value)}
                  placeholder="可选，默认取文件名"
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">完整版本名称</label>
                <input
                  type="text"
                  value={importName}
                  onChange={(e) => setImportName(e.target.value)}
                  placeholder="例如：Promo-RLVR Text 9B Run-4 (新基线)"
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">实验条件说明</label>
                <input
                  type="text"
                  value={importCond}
                  onChange={(e) => setImportCond(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={importSetActive}
                  onChange={(e) => setImportSetActive(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>导入后立即设为该赛道当前展示基线</span>
              </label>

              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5" />
                <span>选择 JSON / JSONL 文件</span>
                <input type="file" accept=".json,.jsonl,.txt" className="hidden" onChange={handleFileChange} />
              </label>
            </div>

            {importError && <p className="text-xs text-red-600 bg-red-50 px-3 py-2 rounded-lg">{importError}</p>}
            {importSuccess && (
              <p className="text-xs text-emerald-700 bg-emerald-50 px-3 py-2 rounded-lg">{importSuccess}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
