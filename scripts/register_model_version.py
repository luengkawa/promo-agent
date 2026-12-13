#!/usr/bin/env python3
"""
热插拔模型版本注册工具（无需修改任何前端代码）

当纯文本方向新一轮训练完成后，将新的 *_details.jsonl 文件通过本脚本导入为标准化数据包，
并自动写入 public/data-packs/registry.json（可选设为当前默认纯文本/多模态展示基线）。

用法示例：
  python3 scripts/register_model_version.py \
    --id text_9b_v3_run4 \
    --track text \
    --name "Promo-RLVR Text 9B Run-4 (新基线)" \
    --short-name "Text 9B R4" \
    --model-base "Qwen3.5-9B (Run-4 GRPO LoRA)" \
    --paradigm "纯文本新一代 RLVR + Adaptive BoN" \
    --eval-condition "纯文本 284 题全量盲测" \
    --hardware "Single RTX 4090 / 48GB" \
    --set-active \
    --files /path/to/eval200_details.jsonl /path/to/ab_heldout60_details.jsonl /path/to/heldout24_details.jsonl
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Dict, List

from build_data_pack import load_jsonl, normalize_version_records, save_json


def main() -> None:
    parser = argparse.ArgumentParser(description="Register a new model version pack into Promo-Agent")
    parser.add_argument("--id", required=True, help="Unique version ID, e.g. text_9b_run4")
    parser.add_argument("--track", choices=["text", "multimodal"], required=True)
    parser.add_argument("--name", required=True, help="Display name")
    parser.add_argument("--short-name", required=True, help="Short column label")
    parser.add_argument("--model-base", required=True)
    parser.add_argument("--paradigm", required=True)
    parser.add_argument("--eval-condition", required=True)
    parser.add_argument("--hardware", default="GPU Offline Eval")
    parser.add_argument("--status", default="verified_release")
    parser.add_argument("--set-active", action="store_true", help="Switch active version for this track")
    parser.add_argument("--files", nargs="+", required=True, help="One or more *_details.jsonl files")
    parser.add_argument(
        "--data-packs-dir",
        type=Path,
        default=Path(__file__).resolve().parent.parent / "public/data-packs",
    )
    args = parser.parse_args()

    dp_dir = args.data_packs_dir.resolve()
    problems = json.loads((dp_dir / "problems_284.json").read_text(encoding="utf-8"))
    problems_map = {p["problem_id"]: p for p in problems}

    raw_rows: List[Dict[str, Any]] = []
    for f in args.files:
        raw_rows.extend(load_jsonl(Path(f)))

    compact, traces, summary = normalize_version_records(
        raw_rows, problems_map, is_mm=(args.track == "multimodal")
    )

    pack_file = dp_dir / "versions" / f"{args.id}.json"
    save_json(pack_file, {"version_id": args.id, "summary": summary, "records": compact}, compact=True)

    # Merge traces into split shards
    shards_dir = dp_dir / "shards"
    by_split: Dict[str, Dict[str, Any]] = {}
    for pid, tr in traces.items():
        sp = problems_map[pid]["split"]
        if sp not in by_split:
            shard_file = shards_dir / f"{sp}.json"
            by_split[sp] = json.loads(shard_file.read_text(encoding="utf-8")) if shard_file.exists() else {}
        by_split[sp].setdefault(pid, {})[args.id] = tr
    for sp, data in by_split.items():
        save_json(shards_dir / f"{sp}.json", data, compact=True)

    reg_path = dp_dir / "registry.json"
    registry = json.loads(reg_path.read_text(encoding="utf-8"))
    registry["versions"] = [v for v in registry["versions"] if v["id"] != args.id]
    entry = {
        "id": args.id,
        "track": args.track,
        "name": args.name,
        "short_name": args.short_name,
        "model_base": args.model_base,
        "paradigm": args.paradigm,
        "eval_condition": args.eval_condition,
        "hardware": args.hardware,
        "status": args.status,
        "is_default_active": bool(args.set_active),
        "pack_url": f"./data-packs/versions/{args.id}.json",
        "has_traces": True,
        "summary": summary,
    }
    registry["versions"].insert(0, entry)
    if args.set_active:
        registry["active_versions"][args.track] = args.id
        registry["track_status"][args.track]["baseline_version_id"] = args.id
        registry["track_status"][args.track]["headline_accuracy"] = f"{summary['strict_opt'] * 100:.2f}%"
        for v in registry["versions"]:
            if v["track"] == args.track and v["id"] != args.id:
                v["is_default_active"] = False

    save_json(reg_path, registry, compact=False)
    print(f"Registered version '{args.id}' ({summary['strict_cnt']}/{summary['n']} = {summary['strict_opt']*100:.2f}%)")


if __name__ == "__main__":
    main()
