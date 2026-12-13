/**
 * 预留模型实时推理接入适配器（Live Model Inference Adapter）
 *
 * 第一版零 GPU、零托管成本，默认未连接远端 GPU；
 * 当后续部署 vLLM Multi-LoRA Serving 或自建 FastAPI 网关（server/app.py）后，
 * 可在此配置端点地址与路由策略，实现无缝切换至“模型实时推理”。
 */

import type { CheckoutPlan, ProblemV2 } from '../types/promo';

export interface LiveInferenceConfig {
  enabled: boolean;
  endpointUrl: string;
  apiKey: string;
  textAdapter: string;
  multimodalAdapter: string;
  enableV25FrozenRepair: boolean;
  adaptiveBonK: number;
}

export const DEFAULT_LIVE_CONFIG: LiveInferenceConfig = {
  enabled: false,
  endpointUrl: '',
  apiKey: '',
  textAdapter: 'promo-rlvr-9b-grpo-it3',
  multimodalAdapter: 'mm-promo-agent-v23-traj-kl',
  enableV25FrozenRepair: true,
  adaptiveBonK: 4,
};

const STORAGE_KEY = 'promo_agent_live_inference_cfg_v1';

export function loadLiveConfig(): LiveInferenceConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LIVE_CONFIG };
    return { ...DEFAULT_LIVE_CONFIG, ...JSON.parse(raw), apiKey: '' };
  } catch {
    return { ...DEFAULT_LIVE_CONFIG };
  }
}

export function saveLiveConfig(cfg: LiveInferenceConfig): void {
  try {
    // Never persist apiKey into localStorage
    const { apiKey: _omit, ...safe } = cfg;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(safe));
  } catch {
    // ignore storage errors
  }
}

export interface LiveInferenceResponse {
  ok: boolean;
  mode: 'LIVE_INFERENCE' | 'NOT_CONFIGURED' | 'ERROR';
  message: string;
  adapter_used?: string;
  checkouts?: CheckoutPlan[];
  total_cents?: number;
  latency_ms?: number;
  raw_trace?: string;
}

export async function testLiveEndpoint(cfg: LiveInferenceConfig): Promise<{ ok: boolean; detail: string }> {
  if (!cfg.endpointUrl.trim()) {
    return { ok: false, detail: '尚未填写推理网关 URL（当前为预留接口状态）' };
  }
  const base = cfg.endpointUrl.replace(/\/+$/, '');
  try {
    const res = await fetch(`${base}/health`, {
      method: 'GET',
      headers: cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : undefined,
    });
    if (!res.ok) {
      return { ok: false, detail: `网关返回状态码 HTTP ${res.status}` };
    }
    const data = await res.json().catch(() => ({}));
    return {
      ok: true,
      detail: `连接成功 · 服务状态: ${data.status || 'ok'} · 模式: ${data.mode || 'vLLM / FastAPI'}`,
    };
  } catch (err) {
    return {
      ok: false,
      detail: `无法访问推理网关（请确认服务已启动且已配置 CORS）：${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function invokeLiveInference(
  cfg: LiveInferenceConfig,
  payload: { modality: 'text' | 'screenshot'; problem?: ProblemV2; prompt?: string; imageUrl?: string }
): Promise<LiveInferenceResponse> {
  if (!cfg.enabled || !cfg.endpointUrl.trim()) {
    return {
      ok: false,
      mode: 'NOT_CONFIGURED',
      message:
        '当前版本未接入实时 GPU 推理端点。系统严格区分来源：可体验「真实历史回放」与「CPU 实时精确求解」，或配置自建 vLLM / FastAPI 端点开启模型实时推理。',
    };
  }
  const base = cfg.endpointUrl.replace(/\/+$/, '');
  const t0 = performance.now();
  try {
    const res = await fetch(`${base}/api/v1/infer`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
      },
      body: JSON.stringify({
        modality: payload.modality,
        adapter: payload.modality === 'screenshot' ? cfg.multimodalAdapter : cfg.textAdapter,
        enable_v25_repair: cfg.enableV25FrozenRepair,
        adaptive_bon_k: cfg.adaptiveBonK,
        problem: payload.problem,
        prompt: payload.prompt,
        image_url: payload.imageUrl,
      }),
    });
    if (!res.ok) {
      return {
        ok: false,
        mode: 'ERROR',
        message: `实时推理接口返回 HTTP ${res.status}`,
      };
    }
    const data = await res.json();
    return {
      ok: Boolean(data.ok),
      mode: 'LIVE_INFERENCE',
      message: data.message || '实时模型推理完成',
      adapter_used: data.adapter_used,
      checkouts: data.checkouts,
      total_cents: data.total_cents,
      latency_ms: Math.round(performance.now() - t0),
      raw_trace: data.raw_trace,
    };
  } catch (err) {
    return {
      ok: false,
      mode: 'ERROR',
      message: `请求实时推理网关失败：${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
