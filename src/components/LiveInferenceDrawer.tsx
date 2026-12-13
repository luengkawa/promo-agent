import React, { useState } from 'react';
import { CheckCircle2, Plug, Server, ShieldAlert, X } from 'lucide-react';
import {
  DEFAULT_LIVE_CONFIG,
  saveLiveConfig,
  testLiveEndpoint,
  type LiveInferenceConfig,
} from '../services/liveInferenceAdapter';

interface LiveInferenceDrawerProps {
  open: boolean;
  onClose: () => void;
  config: LiveInferenceConfig;
  onChange: (cfg: LiveInferenceConfig) => void;
}

export const LiveInferenceDrawer: React.FC<LiveInferenceDrawerProps> = ({
  open,
  onClose,
  config,
  onChange,
}) => {
  const [draft, setDraft] = useState<LiveInferenceConfig>(config);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; detail: string } | null>(null);

  if (!open) return null;

  const handleSave = () => {
    saveLiveConfig(draft);
    onChange(draft);
    onClose();
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    const res = await testLiveEndpoint(draft);
    setTestResult(res);
    setTesting(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-[2px]">
      <div className="w-full max-w-lg bg-[#F8F8F6] h-full shadow-2xl border-l border-slate-900/10 flex flex-col">
        <div className="px-6 py-4 bg-white border-b border-slate-200/80 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Plug className="w-5 h-5 text-amber-600" />
            <div>
              <h2 className="font-semibold text-base text-slate-900">实时模型推理接口（预留配置）</h2>
              <p className="text-xs text-slate-500">vLLM Multi-LoRA Serving / FastAPI 推理网关标准协议</p>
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

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <div className="p-4 rounded-xl bg-amber-50/90 border border-amber-200/90 text-xs text-amber-900 leading-relaxed space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold">
              <ShieldAlert className="w-4 h-4 text-amber-600" />
              <span>第一版零 GPU 零成本说明（严格来源区分）</span>
            </div>
            <p>
              当前公开演示版无需租用 GPU，所有案例默认采用<strong>「真实历史回放」</strong>展示真实评测轨迹，修改购物车参数后由浏览器内<strong>「CPU 实时精算引擎」</strong>在毫秒级重算最优拆单。本面板用于预留未来挂载 Qwen3.5-9B Multi-LoRA 实时推理服务的接口。
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-slate-200/90 space-y-4">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-sm font-medium text-slate-900">启用远端实时推理路由</span>
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
                className="w-4 h-4 accent-slate-900"
              />
            </label>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">推理网关端点 URL</label>
              <input
                type="url"
                value={draft.endpointUrl}
                onChange={(e) => setDraft({ ...draft, endpointUrl: e.target.value })}
                placeholder="例如：https://your-gpu-gateway.example.com"
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">API Token（仅内存会话保存，不落盘）</label>
              <input
                type="password"
                value={draft.apiKey}
                onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                placeholder="可选 Bearer Token"
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-mono"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">纯文本 LoRA 适配器</label>
                <input
                  type="text"
                  value={draft.textAdapter}
                  onChange={(e) => setDraft({ ...draft, textAdapter: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">多模态 LoRA 适配器</label>
                <input
                  type="text"
                  value={draft.multimodalAdapter}
                  onChange={(e) => setDraft({ ...draft, multimodalAdapter: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg font-mono"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.enableV25FrozenRepair}
                  onChange={(e) => setDraft({ ...draft, enableV25FrozenRepair: e.target.checked })}
                  className="rounded border-slate-300"
                />
                <span>开启 v2.5 冻结局部活动修复</span>
              </label>

              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-600">Adaptive BoN K:</span>
                <select
                  value={draft.adaptiveBonK}
                  onChange={(e) => setDraft({ ...draft, adaptiveBonK: Number(e.target.value) })}
                  className="px-2 py-1 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value={1}>1 (Greedy)</option>
                  <option value={4}>4 (纯文本默认)</option>
                  <option value={6}>6 (多模态默认)</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={handleTest}
                disabled={testing}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 transition-colors cursor-pointer"
              >
                {testing ? '连通性探测中...' : '测试 /health 连通性'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraft({ ...DEFAULT_LIVE_CONFIG });
                  setTestResult(null);
                }}
                className="px-3 py-1.5 rounded-lg text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                重置默认
              </button>
            </div>

            {testResult && (
              <div
                className={`p-3 rounded-lg text-xs flex items-start gap-2 ${
                  testResult.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-700'
                }`}
              >
                <CheckCircle2 className={`w-4 h-4 shrink-0 mt-0.5 ${testResult.ok ? 'text-emerald-600' : 'text-slate-400'}`} />
                <span>{testResult.detail}</span>
              </div>
            )}
          </div>

          {/* API Contract Preview */}
          <div className="p-4 rounded-2xl bg-slate-900 text-slate-100 space-y-2">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
              <Server className="w-3.5 h-3.5 text-[#FF5A36]" />
              <span>预留后端接口契约（已提供 server/app.py 脚手架）</span>
            </div>
            <pre className="text-[11px] font-mono text-slate-300 overflow-x-auto leading-relaxed">
{`POST /api/v1/infer
{
  "modality": "screenshot" | "text",
  "adapter": "${draft.multimodalAdapter}",
  "enable_v25_repair": ${draft.enableV25FrozenRepair},
  "adaptive_bon_k": ${draft.adaptiveBonK},
  "problem": { ...ProblemV2 }
}
-> { "ok": true, "mode": "LIVE_INFERENCE",
     "checkouts": [...], "total_cents": 215415 }`}
            </pre>
          </div>
        </div>

        <div className="px-6 py-4 bg-white border-t border-slate-200/80 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-4 py-2 rounded-lg text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
          >
            保存接口配置
          </button>
        </div>
      </div>
    </div>
  );
};
