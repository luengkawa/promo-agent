"""
Promo-Agent 实时模型推理提供者抽象层（预留未来 GPU / vLLM Multi-LoRA 接入）

第一版默认使用 ReservedProvider（零 GPU 依赖），明确告知调用方当前为预留态，
绝不伪造实时模型推理。未来部署 vLLM Multi-LoRA Serving 后，只需配置环境变量
PROMO_VLLM_BASE_URL，即可按请求模态（纯文本 / 购物车截图）自动路由至对应 222MB LoRA。
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Any, Dict, Optional

import httpx


@dataclass
class InferenceRequestPayload:
    modality: str  # "text" | "screenshot"
    adapter: str
    enable_v25_repair: bool = True
    adaptive_bon_k: int = 4
    problem: Optional[Dict[str, Any]] = None
    prompt: Optional[str] = None
    image_url: Optional[str] = None


class BaseInferenceProvider:
    mode_name: str = "reserved"

    async def infer(self, req: InferenceRequestPayload) -> Dict[str, Any]:
        raise NotImplementedError


class ReservedProvider(BaseInferenceProvider):
    """第一版零 GPU 默认实现：明确返回预留状态，严格区分来源。"""

    mode_name = "reserved_zero_gpu"

    async def infer(self, req: InferenceRequestPayload) -> Dict[str, Any]:
        return {
            "ok": False,
            "mode": "NOT_CONFIGURED",
            "adapter_used": req.adapter,
            "message": (
                "当前服务运行在零 GPU 模式（未配置 PROMO_VLLM_BASE_URL）。"
                "请在前端使用「真实历史回放」或「CPU 实时精算」，"
                "或参照 docs/DEPLOYMENT.md 启动 vLLM Multi-LoRA 后端后自动切换实时推理。"
            ),
        }


class VllmMultiLoraProvider(BaseInferenceProvider):
    """面向生产的 vLLM OpenAI-Compatible Multi-LoRA 推理适配器。"""

    mode_name = "vllm_multi_lora"

    def __init__(self, base_url: str, api_key: str = "") -> None:
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key

    async def infer(self, req: InferenceRequestPayload) -> Dict[str, Any]:
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"

        user_content: Any = req.prompt or f"请为以下结构化购物车制定总实付最低的拆单与用券方案：\n{req.problem}"
        if req.modality == "screenshot" and req.image_url:
            user_content = [
                {"type": "image_url", "image_url": {"url": req.image_url}},
                {"type": "text", "text": str(user_content)},
            ]

        body = {
            "model": req.adapter,
            "messages": [
                {
                    "role": "system",
                    "content": "你是 Promo-Agent 电商精算专家，请输出严格合法的拆单与用券 JSON 方案。",
                },
                {"role": "user", "content": user_content},
            ],
            "temperature": 0.0 if req.adaptive_bon_k <= 1 else 0.7,
            "max_tokens": 4096,
        }

        async with httpx.AsyncClient(timeout=120.0) as client:
            resp = await client.post(f"{self.base_url}/v1/chat/completions", json=body, headers=headers)
            resp.raise_for_status()
            data = resp.json()

        content = data.get("choices", [{}])[0].get("message", {}).get("content", "")
        return {
            "ok": True,
            "mode": "LIVE_INFERENCE",
            "adapter_used": req.adapter,
            "message": f"vLLM Multi-LoRA ({req.adapter}) 实时推理完成",
            "raw_trace": content,
        }


def build_provider() -> BaseInferenceProvider:
    base_url = os.getenv("PROMO_VLLM_BASE_URL", "").strip()
    api_key = os.getenv("PROMO_VLLM_API_KEY", "").strip()
    if base_url:
        return VllmMultiLoraProvider(base_url=base_url, api_key=api_key)
    return ReservedProvider()
