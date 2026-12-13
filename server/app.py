"""
Promo-Agent 可选 FastAPI 推理网关与静态托管服务

职责：
1. /health：探活与当前推理模式声明（reserved_zero_gpu / vllm_multi_lora）
2. /api/v1/registry：读取解耦数据包注册表 public/data-packs/registry.json
3. /api/v1/infer：统一实时模型推理接口（未来挂载 Qwen3.5-9B Multi-LoRA 后端）
4. 当存在 dist/ 构建产物时，自动托管前端 SPA，支持单容器一体化私有部署。
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, Optional

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from providers import InferenceRequestPayload, build_provider

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_PACKS_DIR = ROOT_DIR / "public" / "data-packs"
DIST_DIR = ROOT_DIR / "dist"

app = FastAPI(title="Promo-Agent Inference Gateway", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

provider = build_provider()


class InferBody(BaseModel):
    modality: str = "screenshot"
    adapter: str = "mm-promo-agent-v23-traj-kl"
    enable_v25_repair: bool = True
    adaptive_bon_k: int = 4
    problem: Optional[Dict[str, Any]] = None
    prompt: Optional[str] = None
    image_url: Optional[str] = None


@app.get("/health")
async def health() -> Dict[str, Any]:
    return {
        "status": "ok",
        "service": "promo-agent-gateway",
        "mode": provider.mode_name,
        "live_gpu_connected": provider.mode_name != "reserved_zero_gpu",
    }


@app.get("/api/v1/registry")
async def get_registry() -> Dict[str, Any]:
    reg_path = DATA_PACKS_DIR / "registry.json"
    if not reg_path.exists():
        return {"error": "registry.json not found"}
    return json.loads(reg_path.read_text(encoding="utf-8"))


@app.post("/api/v1/infer")
async def infer(body: InferBody) -> Dict[str, Any]:
    payload = InferenceRequestPayload(
        modality=body.modality,
        adapter=body.adapter,
        enable_v25_repair=body.enable_v25_repair,
        adaptive_bon_k=body.adaptive_bon_k,
        problem=body.problem,
        prompt=body.prompt,
        image_url=body.image_url,
    )
    return await provider.infer(payload)


if DIST_DIR.exists():
    app.mount("/", StaticFiles(directory=str(DIST_DIR), html=True), name="static")
