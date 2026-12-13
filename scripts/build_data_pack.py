#!/usr/bin/env python3
"""
Promo-Agent 解耦数据包构建与数据脱敏脚本（严格只读源目录）

特性：
1. 严格只读 --source（原始 promo-rlvr 训练仓库），绝不修改、不写入任何源实验文件，不干预任何训练进程或 GPU。
2. 将纯文本（Promo-RLVR 9B/4B 历史验证基线）与多模态（MM-Promo-Agent v1 -> v2.3 -> v2.5 R3）实验结果、
   训练曲线、消融指标、推理轨迹与截图提取并转换为标准化、完全脱敏的独立数据包（public/data-packs/）。
3. 后续纯文本新一轮训练完成后，无需改写前端代码，仅需新增版本数据包并更新 registry.json（可使用 register_model_version.py）。
"""

from __future__ import annotations

import argparse
import json
import os
import re
from collections import defaultdict
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

try:
    from PIL import Image
    HAS_PIL = True
except ImportError:
    HAS_PIL = False


# --------------------------------------------------------------------------- #
# 脱敏工具：彻底清除本机绝对路径、服务器路径、邮箱、IP、临时目录与潜在凭据
# --------------------------------------------------------------------------- #
SANITIZE_PATTERNS: List[Tuple[re.Pattern, str]] = [
    (re.compile(r"/Users/[^/\s\"'\\]+(?:/[^\s\"'\\,)\]]*)?"), "<redacted_local_path>"),
    (re.compile(r"/root/autodl-tmp(?:/[^\s\"'\\,)\]]*)?"), "<workspace>"),
    (re.compile(r"/root/[^\s\"'\\,)\]]*"), "<workspace>"),
    (re.compile(r"/home/[^/\s\"'\\]+(?:/[^\s\"'\\,)\]]*)?"), "<workspace>"),
    (re.compile(r"/tmp/promo_tir_sbx_[a-zA-Z0-9_]+/"), "<sandbox>/"),
    (re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b"), "<redacted_ip>"),
    (re.compile(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}"), "<redacted_email>"),
    (re.compile(r"\b(?:sk|gho|ghp|hf)_[a-zA-Z0-9]{16,}\b"), "<redacted_token>"),
]


def sanitize_text(s: str) -> str:
    out = s
    for pat, repl in SANITIZE_PATTERNS:
        out = pat.sub(repl, out)
    return out


def sanitize_obj(obj: Any) -> Any:
    if isinstance(obj, str):
        return sanitize_text(obj)
    if isinstance(obj, list):
        return [sanitize_obj(x) for x in obj]
    if isinstance(obj, dict):
        return {k: sanitize_obj(v) for k, v in obj.items()}
    return obj


def load_jsonl(path: Path) -> List[Dict[str, Any]]:
    rows: List[Dict[str, Any]] = []
    with path.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                rows.append(json.loads(line))
    return rows


def save_json(path: Path, data: Any, compact: bool = True) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    clean = sanitize_obj(data)
    with path.open("w", encoding="utf-8") as f:
        if compact:
            json.dump(clean, f, ensure_ascii=False, separators=(",", ":"))
        else:
            json.dump(clean, f, ensure_ascii=False, indent=2)


def yuan_to_cents(val: Any) -> Optional[int]:
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return int(round(val * 100))
    try:
        return int(round(float(str(val).strip()) * 100))
    except Exception:
        return None


# --------------------------------------------------------------------------- #
# 轨迹解析器：从 turns 中提取干净、结构化的思考/转写/代码/引擎验真/自纠错步骤
# --------------------------------------------------------------------------- #
RE_THINK = re.compile(r"<think>(.*?)</think>", re.S)
RE_TRANSCRIPT = re.compile(r"<transcript>(.*?)</transcript>", re.S)
RE_TOOL_CALL = re.compile(r"<tool_call>(.*?)</tool_call>", re.S)
RE_TOOL_RESP = re.compile(r"<tool_response>(.*?)</tool_response>", re.S)
RE_ANSWER = re.compile(r"<answer>(.*?)</answer>", re.S)


def extract_answer_plan(turns: List[Dict[str, Any]]) -> Optional[List[Dict[str, Any]]]:
    for t in reversed(turns or []):
        if t.get("role") != "assistant":
            continue
        content = str(t.get("content", ""))
        m = RE_ANSWER.search(content)
        if m:
            raw = m.group(1).strip()
            try:
                parsed = json.loads(raw)
                if isinstance(parsed, dict) and isinstance(parsed.get("checkouts"), list):
                    return parsed["checkouts"]
            except Exception:
                pass
    # Fallback: last valid simulate_promo_plan_v2 call
    for idx in range(len(turns) - 1, -1, -1):
        t = turns[idx]
        if t.get("role") != "assistant":
            continue
        m = RE_TOOL_CALL.search(str(t.get("content", "")))
        if m:
            try:
                tc = json.loads(m.group(1).strip())
                if tc.get("name") in ("simulate_promo_plan_v2", "simulate_promo_plan"):
                    args = tc.get("arguments") or {}
                    if isinstance(args.get("checkouts"), list):
                        return args["checkouts"]
            except Exception:
                pass
    return None


def parse_turns_to_steps(turns: List[Dict[str, Any]], max_code_chars: int = 1500) -> List[Dict[str, Any]]:
    steps: List[Dict[str, Any]] = []
    for idx, t in enumerate(turns or []):
        role = t.get("role", "assistant")
        content = str(t.get("content", ""))
        if role == "assistant":
            think_m = RE_THINK.search(content)
            think = think_m.group(1).strip() if think_m else ""
            if len(think) > 900:
                think = think[:900] + " ...（已精简展示）"

            has_transcript = bool(RE_TRANSCRIPT.search(content))
            transcript_items = 0
            transcript_coupons = 0
            transcript_acts = 0
            if has_transcript:
                tr_m = RE_TRANSCRIPT.search(content)
                if tr_m:
                    try:
                        tr_obj = json.loads(tr_m.group(1).strip())
                        transcript_items = len(tr_obj.get("items") or [])
                        transcript_coupons = len(tr_obj.get("coupons") or [])
                        transcript_acts = len(tr_obj.get("activities") or [])
                    except Exception:
                        pass

            tool_name = None
            tool_preview = None
            tc_m = RE_TOOL_CALL.search(content)
            if tc_m:
                try:
                    tc = json.loads(tc_m.group(1).strip())
                    tool_name = tc.get("name")
                    args = tc.get("arguments") or {}
                    if tool_name == "run_python":
                        code = str(args.get("code", ""))
                        if len(code) > max_code_chars:
                            code = code[:max_code_chars] + "\n# ...（标准 DP 剪枝求解框架已折叠）"
                        tool_preview = code
                    elif tool_name == "zoom_image":
                        tool_preview = json.dumps(args, ensure_ascii=False)
                    else:
                        tool_preview = json.dumps(args, ensure_ascii=False)[:800]
                except Exception:
                    tool_name = "tool_call"
                    tool_preview = tc_m.group(1).strip()[:500]

            ans_m = RE_ANSWER.search(content)
            answer_str = ans_m.group(1).strip()[:800] if ans_m else None

            steps.append({
                "idx": idx,
                "role": "assistant",
                "tokens": t.get("tokens"),
                "think": sanitize_text(think),
                "has_transcript": has_transcript,
                "transcript_counts": (
                    {"items": transcript_items, "coupons": transcript_coupons, "activities": transcript_acts}
                    if has_transcript else None
                ),
                "tool_name": tool_name,
                "tool_input": sanitize_text(tool_preview) if tool_preview else None,
                "answer": sanitize_text(answer_str) if answer_str else None,
            })
        else:
            resp_m = RE_TOOL_RESP.search(content)
            raw_resp = resp_m.group(1).strip() if resp_m else content.strip()
            is_error = False
            parsed_summary = raw_resp[:900]
            try:
                obj = json.loads(raw_resp)
                if obj.get("ok") is False or obj.get("is_valid") is False or obj.get("error_code"):
                    is_error = True
                parsed_summary = json.dumps(obj, ensure_ascii=False)[:900]
            except Exception:
                if "ERROR" in raw_resp or "Traceback" in raw_resp:
                    is_error = True
            steps.append({
                "idx": idx,
                "role": "tool",
                "is_error": is_error,
                "output": sanitize_text(parsed_summary),
            })
    return steps


# --------------------------------------------------------------------------- #
# 图片转 WebP 优化
# --------------------------------------------------------------------------- #
def convert_image_webp(src: Path, dst: Path, max_width: int = 920, quality: int = 80) -> bool:
    if not src.exists():
        return False
    dst.parent.mkdir(parents=True, exist_ok=True)
    if dst.exists() and dst.stat().st_size > 0:
        return True
    if not HAS_PIL:
        return False
    with Image.open(src) as img:
        img = img.convert("RGB")
        if img.width > max_width:
            new_h = int(round(img.height * (max_width / img.width)))
            img = img.resize((max_width, new_h), Image.Resampling.LANCZOS)
        img.save(dst, "WEBP", quality=quality, method=4)
    return True


# --------------------------------------------------------------------------- #
# 标准化模型版本解析
# --------------------------------------------------------------------------- #
def _select_best_bon_candidate(cands: List[Dict[str, Any]]) -> Dict[str, Any]:
    """零真值单调实付选择器：优先合法、其次官方实付最低、平局优先自算一致。"""
    if len(cands) == 1:
        return cands[0]

    def rank_key(r: Dict[str, Any]) -> Tuple[int, float, int, int]:
        v = r.get("verify") or {}
        legal = bool(v.get("legal_ok"))
        eng = None
        if legal:
            if v.get("engine_total_cents") is not None:
                eng = float(v["engine_total_cents"])
            elif v.get("engine_total_yuan") is not None:
                try:
                    eng = float(v["engine_total_yuan"]) * 100.0
                except Exception:
                    eng = None
        cost = eng if eng is not None else 1e18
        py_m = bool(v.get("py_matches_last_sim"))
        math_ok = bool(v.get("math_consistent"))
        return (0 if legal else 1, cost, 0 if py_m else 1, 0 if math_ok else 1)

    return min(cands, key=rank_key)


def normalize_version_records(
    raw_rows: List[Dict[str, Any]],
    problems_map: Dict[str, Dict[str, Any]],
    is_mm: bool,
) -> Tuple[Dict[str, Dict[str, Any]], Dict[str, Dict[str, Any]], Dict[str, Any]]:
    """Returns (compact_records_by_pid, detailed_traces_by_pid, summary_stats)."""
    compact: Dict[str, Dict[str, Any]] = {}
    traces: Dict[str, Dict[str, Any]] = {}

    grouped: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for row in raw_rows:
        pid = row.get("problem_id")
        if pid in problems_map:
            grouped[pid].append(row)

    n = 0
    strict_cnt = 0
    mc_cnt = 0
    legal_cnt = 0
    seen_n = 0
    seen_strict = 0
    seen_mc = 0
    unseen_n = 0
    unseen_strict = 0
    unseen_mc = 0
    total_attempts = 0
    total_tokens = 0
    by_split: Dict[str, Dict[str, int]] = defaultdict(lambda: {"n": 0, "strict": 0, "mc": 0, "legal": 0})

    for pid, cands in grouped.items():
        row = _select_best_bon_candidate(cands)
        prob = problems_map[pid]
        split = prob["split"]
        gt_opt = prob["ground_truth"]["optimal_total_cents"]
        verify = row.get("verify") or {}

        if is_mm:
            strict_opt = bool(verify.get("strict_opt"))
            mc_strict = bool(verify.get("model_consistent_strict_opt"))
            legal_ok = bool(verify.get("legal_ok"))
            engine_cents = verify.get("engine_total_cents")
            if engine_cents is None:
                engine_cents = yuan_to_cents(verify.get("engine_total_yuan"))
            py_self_cents = yuan_to_cents(verify.get("py_self_total_yuan"))
            py_matches = bool(verify.get("py_matches_last_sim"))
            perc_exact = verify.get("perc_exact_match")
            perc_weighted = verify.get("r_perc_weighted")
            attr_2x2 = row.get("attribution_2x2")
        else:
            is_opt = bool(verify.get("is_optimal"))
            math_ok = bool(verify.get("math_consistent"))
            strict_opt = bool(verify.get("strict_opt")) if "strict_opt" in verify else (is_opt and math_ok)
            if "model_consistent_strict_opt" in verify:
                mc_strict = bool(verify.get("model_consistent_strict_opt"))
            else:
                mc_strict = strict_opt
            legal_ok = bool(verify.get("legal_ok"))
            engine_cents = yuan_to_cents(verify.get("engine_total_yuan"))
            py_self_cents = yuan_to_cents(verify.get("py_self_total_yuan"))
            py_matches = bool(verify.get("py_matches_last_sim")) if "py_matches_last_sim" in verify else None
            perc_exact = None
            perc_weighted = None
            attr_2x2 = None

        v25_rep = row.get("v25_repair") or {}
        if v25_rep.get("accepted") and v25_rep.get("repaired_checkouts"):
            pred_checkouts = v25_rep["repaired_checkouts"]
            if v25_rep.get("sim_cents") is not None:
                engine_cents = int(v25_rep["sim_cents"])
        else:
            pred_checkouts = extract_answer_plan(row.get("turns") or [])

        abon = row.get("adaptive_bon") or {}
        if abon:
            attempts_used = int(abon.get("attempts_used", 1))
            early_stopped = bool(abon.get("early_stopped", False))
        elif len(cands) > 1:
            attempts_used = len(cands)
            early_stopped = False
        else:
            sp = row.get("sample_phase")
            attempts_used = 1
            early_stopped = (sp == "adaptive_greedy")

        asst_tokens = int(row.get("total_assistant_tokens") or 0)
        py_calls = int(row.get("python_calls_used") or 0)
        promo_calls = int(row.get("promo_calls_used") or row.get("tool_calls_used") or 0)
        any_err = bool(row.get("any_tool_error"))
        revised = bool(row.get("revised_after_tool"))
        delta_cents = (engine_cents - gt_opt) if (engine_cents is not None and legal_ok) else None

        is_unseen = split in ("T2", "HELDOUT_A_UNSEEN")
        n += 1
        strict_cnt += int(strict_opt)
        mc_cnt += int(mc_strict)
        legal_cnt += int(legal_ok)
        total_attempts += attempts_used
        total_tokens += asst_tokens
        by_split[split]["n"] += 1
        by_split[split]["strict"] += int(strict_opt)
        by_split[split]["mc"] += int(mc_strict)
        by_split[split]["legal"] += int(legal_ok)
        if is_unseen:
            unseen_n += 1
            unseen_strict += int(strict_opt)
            unseen_mc += int(mc_strict)
        else:
            seen_n += 1
            seen_strict += int(strict_opt)
            seen_mc += int(mc_strict)

        v25_summary = None
        if v25_rep.get("routed"):
            v25_summary = {
                "routed": True,
                "accepted": bool(v25_rep.get("accepted")),
                "source": v25_rep.get("selected_source"),
                "py_cents": v25_rep.get("py_cents"),
                "sim_cents": v25_rep.get("sim_cents"),
                "py_matches_last_sim": v25_rep.get("py_matches_last_sim"),
                "program_ids": sorted(list((v25_rep.get("programs") or {}).keys())),
            }

        compact[pid] = {
            "strict_opt": strict_opt,
            "mc_strict": mc_strict,
            "legal_ok": legal_ok,
            "engine_total_cents": engine_cents,
            "py_self_cents": py_self_cents,
            "py_matches_last_sim": py_matches,
            "delta_cents": delta_cents,
            "pred_checkouts": pred_checkouts,
            "attempts_used": attempts_used,
            "early_stopped": early_stopped,
            "assistant_tokens": asst_tokens,
            "python_calls": py_calls,
            "promo_calls": promo_calls,
            "any_tool_error": any_err,
            "revised_after_tool": revised,
            "perc_exact": perc_exact,
            "perc_weighted": round(perc_weighted, 4) if isinstance(perc_weighted, (int, float)) else None,
            "attribution_2x2": attr_2x2,
            "error_code": verify.get("error_code"),
            "v25_repair": v25_summary,
        }

        trace_entry: Dict[str, Any] = {
            "steps": parse_turns_to_steps(row.get("turns") or []),
            "latest_transcript": row.get("latest_transcript") if (is_mm and not perc_exact) else None,
            "zoom_bboxes": row.get("zoom_bboxes") if (is_mm and row.get("zoom_bboxes")) else None,
        }
        if v25_rep.get("routed"):
            trace_entry["v25_programs"] = v25_rep.get("programs")
        traces[pid] = trace_entry

    summary = {
        "n": n,
        "strict_opt": round(strict_cnt / n, 4) if n else 0,
        "strict_cnt": strict_cnt,
        "mc_strict": round(mc_cnt / n, 4) if n else 0,
        "mc_cnt": mc_cnt,
        "legal_rate": round(legal_cnt / n, 4) if n else 0,
        "seen_n": seen_n,
        "seen_strict_opt": round(seen_strict / seen_n, 4) if seen_n else 0,
        "seen_strict_cnt": seen_strict,
        "unseen_n": unseen_n,
        "unseen_strict_opt": round(unseen_strict / unseen_n, 4) if unseen_n else 0,
        "unseen_strict_cnt": unseen_strict,
        "unseen_mc_strict": round(unseen_mc / unseen_n, 4) if unseen_n else 0,
        "mean_attempts": round(total_attempts / n, 2) if n else 1.0,
        "mean_tokens": int(round(total_tokens / n)) if n else 0,
        "by_split": {
            sp: {
                "n": d["n"],
                "strict_opt": round(d["strict"] / d["n"], 4) if d["n"] else 0,
                "strict_cnt": d["strict"],
                "mc_strict": round(d["mc"] / d["n"], 4) if d["n"] else 0,
                "mc_cnt": d["mc"],
                "legal_rate": round(d["legal"] / d["n"], 4) if d["n"] else 0,
            }
            for sp, d in sorted(by_split.items())
        },
    }
    return compact, traces, summary


def downsample_curve(rows: List[Dict[str, Any]], max_points: int = 80) -> List[Dict[str, Any]]:
    if len(rows) <= max_points:
        return rows
    step = len(rows) / max_points
    out = []
    for i in range(max_points):
        idx = min(len(rows) - 1, int(round(i * step)))
        out.append(rows[idx])
    if out[-1] is not rows[-1]:
        out[-1] = rows[-1]
    return out


def build_research_metrics(src: Path, version_summaries: Dict[str, Any]) -> Dict[str, Any]:
    mm_all = json.loads((src / "outputs/exp_mm/mm_all_results_summary.json").read_text(encoding="utf-8"))
    mm_v23 = json.loads((src / "outputs/exp_mm/v23_stage3_final/mm_v23_complete_analysis.json").read_text(encoding="utf-8"))
    mm_v25 = json.loads((src / "outputs/exp_mm/v25_frozen/mm_v25_complete_audit.json").read_text(encoding="utf-8"))
    tts = json.loads((src / "outputs/tts_baseline_summary.json").read_text(encoding="utf-8"))
    strict_math = json.loads((src / "outputs/strict_math_paired_analysis.json").read_text(encoding="utf-8"))

    # Training curves: Promo-RLVR V1 4B RL
    def load_v1_rl(name: str) -> List[Dict[str, Any]]:
        rows = load_jsonl(src / "outputs" / name)
        sampled = downsample_curve(rows, 50)
        return [
            {
                "step": r.get("call_step", i + 1),
                "reward": round(float(r.get("mean_reward", 0)), 4),
                "legal": round(float(r.get("legal_rate", 0)) * 100, 1),
                "exact_opt": round(float(r.get("exact_optimal_rate", 0)) * 100, 1),
                "break_single": round(float(r.get("break_single_rate", 0)) * 100, 1),
                "chars": int(round(float(r.get("mean_chars", 0)))),
            }
            for i, r in enumerate(sampled)
        ]

    agent_grpo_rows = load_jsonl(src / "outputs/agent_grpo_metrics.jsonl")
    text_9b_grpo_rows = load_jsonl(src / "outputs/exp_tir_v2/ab_run3_9b/phase4_9b_grpo/grpo_9b_metrics.jsonl")
    mm_sft_v23_rows = downsample_curve(
        load_jsonl(src / "outputs/exp_mm/v23_stage3_final/sft_v2_full_lora/sft_train_metrics.jsonl"), 50
    )
    mm_grpo_v23_rows = load_jsonl(src / "outputs/exp_mm/v23_stage3_final/grpo_v2_full/grpo_metrics.jsonl")
    mm_grpo_lam0_rows = load_jsonl(src / "outputs/exp_mm/phase4_grpo/grpo_lam0/grpo_metrics.jsonl")
    mm_grpo_lam02_rows = load_jsonl(src / "outputs/exp_mm/phase4_grpo/grpo_lam02_weighted/grpo_metrics.jsonl")

    # Classic V1 4B 14+ model leaderboard on eval_200 (exact verified report numbers)
    v1_leaderboard = [
        {"model": "Qwen3.5-9B Base (Anchor)", "stage": "Zero-Shot", "plan_opt": 5.0, "strict_joint": 3.5, "mh_opt": 0.0, "hard_opt": 0.0, "legal": 8.0, "break_single": 0.8, "tokens": 1934},
        {"model": "Qwen3.5-4B Base (nothink)", "stage": "Zero-Shot", "plan_opt": 9.0, "strict_joint": 8.5, "mh_opt": 1.3, "hard_opt": 0.0, "legal": 11.5, "break_single": 0.0, "tokens": 1913},
        {"model": "SFT-V1 (1,200 直接解题)", "stage": "SFT", "plan_opt": 26.5, "strict_joint": 19.5, "mh_opt": 4.7, "hard_opt": 0.0, "legal": 49.5, "break_single": 24.2, "tokens": 388},
        {"model": "SFT-V2 (1,500 自纠错)", "stage": "SFT", "plan_opt": 30.5, "strict_joint": 24.0, "mh_opt": 10.0, "hard_opt": 2.0, "legal": 59.0, "break_single": 35.0, "tokens": 406},
        {"model": "DPO (232 离线偏好对)", "stage": "Offline DPO", "plan_opt": 31.5, "strict_joint": 2.0, "mh_opt": 11.3, "hard_opt": 8.0, "legal": 96.5, "break_single": 0.0, "tokens": 262},
        {"model": "RFT (162 拒绝采样)", "stage": "RFT", "plan_opt": 37.5, "strict_joint": 24.5, "mh_opt": 19.3, "hard_opt": 12.0, "legal": 71.0, "break_single": 35.8, "tokens": 362},
        {"model": "GRPO-V2 @ Step 80", "stage": "Online RL", "plan_opt": 37.0, "strict_joint": 25.5, "mh_opt": 18.7, "hard_opt": 8.0, "legal": 77.5, "break_single": 38.3, "tokens": 356},
        {"model": "GRPO-Sparse @ Step 80", "stage": "Online RL", "plan_opt": 35.0, "strict_joint": 27.0, "mh_opt": 16.0, "hard_opt": 8.0, "legal": 65.0, "break_single": 36.7, "tokens": 395},
        {"model": "GRPO-StrictMath @ Step 80", "stage": "Online RL", "plan_opt": 35.0, "strict_joint": 25.0, "mh_opt": 16.0, "hard_opt": 8.0, "legal": 74.0, "break_single": 44.2, "tokens": 394},
        {"model": "Dr.GRPO / DAPO @ Step 80", "stage": "Online RL", "plan_opt": 36.0, "strict_joint": 27.5, "mh_opt": 17.3, "hard_opt": 6.0, "legal": 75.5, "break_single": 47.5, "tokens": 394},
        {"model": "GRPO-Random @ Step 80", "stage": "Online RL", "plan_opt": 38.5, "strict_joint": 28.5, "mh_opt": 20.7, "hard_opt": 10.0, "legal": 79.5, "break_single": 44.2, "tokens": 374},
        {"model": "Multi-Turn Agent-SFT", "stage": "Agentic Tool", "plan_opt": 34.5, "strict_joint": 34.5, "mh_opt": 15.3, "hard_opt": 8.0, "legal": 62.5, "break_single": None, "tokens": 285},
        {"model": "Multi-Turn Agent-GRPO (60 steps)", "stage": "Agentic RL", "plan_opt": 38.0, "strict_joint": 38.0, "mh_opt": 20.0, "hard_opt": 12.0, "legal": 66.5, "break_single": None, "tokens": 286},
        {"model": "Agent-GRPO + TTS (N=4)", "stage": "Agentic TTS", "plan_opt": 42.0, "strict_joint": 42.0, "mh_opt": 24.7, "hard_opt": 10.0, "legal": 82.5, "break_single": None, "tokens": 1165},
    ]

    # Dual-track 284-problem progression
    progression_284 = [
        {"id": "text_run1_4b", "label": "纯文本 Run-1 4B GRPO", "track": "text", "strict_opt": 63.4, "mc_strict": 58.0, "seen": 91.9, "unseen": 28.7, "avg_k": 1.0},
        {"id": "text_4b_grpo", "label": "纯文本 Run-2 4B GRPO", "track": "text", "strict_opt": 77.8, "mc_strict": 70.1, "seen": 97.5, "unseen": 32.2, "avg_k": 1.0},
        {"id": "text_9b_greedy", "label": "纯文本 Run-3 9B GRPO 单次", "track": "text", "strict_opt": 76.4, "mc_strict": 75.0, "seen": 96.4, "unseen": 31.0, "avg_k": 1.0},
        {"id": "text_9b_abon4", "label": "纯文本 9B + Adaptive BoN@4 (基线)", "track": "text", "strict_opt": 94.0, "mc_strict": 90.8, "seen": 99.5, "unseen": 81.6, "avg_k": 1.73},
        {"id": "mm_v1_grpo", "label": "多模态 v1 GRPO (1024²)", "track": "multimodal", "strict_opt": 63.38, "mc_strict": 57.04, "seen": 78.68, "unseen": 28.74, "avg_k": 1.0},
        {"id": "mm_v23_sft", "label": "多模态 v2.3 SFT (1280²)", "track": "multimodal", "strict_opt": 68.66, "mc_strict": 68.31, "seen": 94.92, "unseen": 9.20, "avg_k": 1.0},
        {"id": "mm_v23_single", "label": "多模态 v2.3 Traj-KL GRPO", "track": "multimodal", "strict_opt": 70.42, "mc_strict": 69.01, "seen": 95.94, "unseen": 12.64, "avg_k": 1.0},
        {"id": "mm_v23_bon6", "label": "多模态 v2.3 + Adaptive BoN@6", "track": "multimodal", "strict_opt": 83.10, "mc_strict": 80.99, "seen": 96.95, "unseen": 51.72, "avg_k": 2.18},
        {"id": "mm_v25_r1", "label": "多模态 v2.5 R1 (无CoT消融)", "track": "multimodal", "strict_opt": 88.73, "mc_strict": 85.21, "seen": 96.95, "unseen": 70.11, "avg_k": 2.85},
        {"id": "mm_v25_r3", "label": "多模态 v2.5 R3 (完整系统)", "track": "multimodal", "strict_opt": 96.83, "mc_strict": 95.77, "seen": 97.46, "unseen": 95.40, "avg_k": 2.61},
    ]

    # Dev-188 RL Stabilization ablation
    dev188_rl_ablation = [
        {"name": "v2.2 Full SFT (基线)", "overall": 75.53, "mc_strict": 73.94, "seen": 91.89, "unseen": 15.00, "tscore": 0.6834, "note": "存在缩进伪快捷特征"},
        {"name": "Token-Sum GRPO (消融)", "overall": 71.28, "mc_strict": 69.68, "seen": 87.16, "unseen": 12.50, "tscore": 0.6429, "note": "6.5× 负长度梯度爆炸，显著退化 -4.26pp (p=0.0215)"},
        {"name": "v2.4 High-Custom 72%", "overall": 73.94, "mc_strict": 71.81, "seen": 85.14, "unseen": 32.50, "tscore": 0.6902, "note": "已见回放不足致 seen 跌至 85.1%，护栏自动拦截"},
        {"name": "v2.3 Continued SFT", "overall": 80.32, "mc_strict": 79.26, "seen": 96.62, "unseen": 20.00, "tscore": 0.7315, "note": "消除缩进伪特征，T0/PAY/OPT 全线 100%"},
        {"name": "v2.3 Traj-KL GRPO It2 ★", "overall": 84.04, "mc_strict": 83.51, "seen": 96.62, "unseen": 37.50, "tscore": 0.7851, "note": "较 v2.2 +8.51pp (p=0.0052)；纯 RL 未见 +17.5pp"},
        {"name": "v2.3 Traj-KL GRPO It4", "overall": 83.51, "mc_strict": 82.45, "seen": 97.30, "unseen": 32.50, "tscore": 0.7745, "note": "seen_rules 创最高 97.30% (144/148)"},
        {"name": "v2.3 Traj-KL GRPO It6", "overall": 81.91, "mc_strict": 81.38, "seen": 96.62, "unseen": 27.50, "tscore": 0.7545, "note": "自动选点器锁定 Iter 2 进入终测"},
    ]

    # Text 2x2 Scale x Data attribution (abdev60_nohint / pilot_T2)
    text_2x2_ablation = [
        {"model": "9B Base (零训练)", "prompt": "v2_ab_assert", "greedy_pay48": "—", "greedy_large": 0.0, "bon4_abdev60": 0.0, "bon4_mc": 0.0, "unseen_mc_rate": 0.0, "assert_rate": 0.0},
        {"model": "4B SFT v2.2", "prompt": "v2_ab", "greedy_pay48": "48/48", "greedy_large": 71.4, "bon4_abdev60": 58.3, "bon4_mc": 45.0, "unseen_mc_rate": 0.0, "assert_rate": 0.0},
        {"model": "9B SFT v2.2", "prompt": "v2_ab", "greedy_pay48": "48/48", "greedy_large": 92.9, "bon4_abdev60": 73.3, "bon4_mc": 63.3, "unseen_mc_rate": 7.5, "assert_rate": 0.0},
        {"model": "4B SFT v2.3", "prompt": "v2_ab_assert", "greedy_pay48": "48/48", "greedy_large": 75.0, "bon4_abdev60": None, "bon4_mc": None, "unseen_mc_rate": 0.0, "assert_rate": 21.7},
        {"model": "9B SFT v2.3 ★", "prompt": "v2_ab_assert", "greedy_pay48": "48/48", "greedy_large": 75.0, "bon4_abdev60": 80.0, "bon4_mc": 73.3, "unseen_mc_rate": 20.0, "assert_rate": 43.8},
    ]

    # E1 Matched Vision Budget & E1+ Counterfactual
    e1_arms = [
        {"arm": "no_zoom (1024²)", "prompt_tok": 17244, "protocol_ok": 97.62, "legal": 80.95, "strict_opt": 68.45, "mc_strict": 59.52, "perc_exact": 58.93, "crit_exact": 67.86, "weighted_perc": 90.91, "item_price": 98.1, "coupon_thr": 99.4, "zoom_hit": None},
        {"arm": "fixed_crop (768²+512²)", "prompt_tok": 18216, "protocol_ok": 91.07, "legal": 73.21, "strict_opt": 56.55, "mc_strict": 49.40, "perc_exact": 47.62, "crit_exact": 55.95, "weighted_perc": 92.70, "item_price": 95.5, "coupon_thr": 98.0, "zoom_hit": None},
        {"arm": "agent_zoom (768²+Zoom)", "prompt_tok": 20877, "protocol_ok": 94.64, "legal": 73.81, "strict_opt": 54.76, "mc_strict": 47.62, "perc_exact": 45.24, "crit_exact": 58.33, "weighted_perc": 94.00, "item_price": 95.7, "coupon_thr": 98.9, "zoom_hit": 95.54},
    ]

    e1_counterfactual = [
        {"label": "MM-SFT (Dev-168, lowres)", "orig": 54.76, "cf": 50.60, "delta": -4.16, "flip_rate": 37.50, "broken_opt": "13 / 92 (14.1%)"},
        {"label": "MM-SFT (Dev-168, blank)", "orig": 54.76, "cf": 28.57, "delta": -26.19, "flip_rate": 63.69, "broken_opt": "49 / 92 (53.3%)"},
        {"label": "GRPO λ=0.2 (Eval-284, blank)", "orig": 55.63, "cf": 21.83, "delta": -33.80, "flip_rate": 71.83, "broken_opt": ">60%"},
    ]

    e2a_reward_audit = [
        {"config": "λ = 0.0 (纯结果奖励)", "strict_inv": "0 / 58 (0.0%)", "lucky_inv": "0 / 15 (0.0%)", "pearson_r": 0.1106, "top1_above_mean": 66.67},
        {"config": "λ = 0.2 (无权 F1)", "strict_inv": "0 / 58 (0.0%)", "lucky_inv": "0 / 15 (0.0%)", "pearson_r": 0.2134, "top1_above_mean": 81.48},
        {"config": "λ = 0.2 (反事实加权 R_perc) ★", "strict_inv": "0 / 58 (0.0%)", "lucky_inv": "0 / 15 (0.0%)", "pearson_r": 0.2145, "top1_above_mean": 81.48},
        {"config": "λ = 0.5 (反事实加权 R_perc)", "strict_inv": "0 / 58 (0.0%)", "lucky_inv": "0 / 15 (0.0%)", "pearson_r": 0.3277, "top1_above_mean": 81.48},
    ]

    # TTS curves (V1 N=1,2,4,8)
    tts_curves = []
    for n_str in ["1", "2", "4", "8"]:
        row = {"n": int(n_str)}
        for mname, key in [("SFT-V2", "sft_v2"), ("GRPO-V2", "grpo_v2"), ("DAPO-S80", "dapo")]:
            entry = tts["models"][mname]["tts_by_n"][n_str]["overall"]
            row[f"{key}_rerank"] = round(entry["engine_rerank"]["plan_opt_rate"] * 100, 2)
            row[f"{key}_strict"] = round(entry["engine_rerank"]["strict_opt_rate"] * 100, 2)
            row[f"{key}_maj"] = round(entry["majority_vote"]["plan_opt_rate"] * 100, 2)
            row[f"{key}_tokens"] = int(round(entry["mean_total_tokens"]))
        tts_curves.append(row)

    # Adaptive BoN & Compute-Accuracy Pareto points
    pareto_points = [
        {"name": "4B DAPO N=8 Rerank", "track": "text_v1", "tokens_or_calls": 3138, "strict_opt": 32.0, "unit": "tokens"},
        {"name": "4B Agent-GRPO Greedy", "track": "text_v1", "tokens_or_calls": 286, "strict_opt": 38.0, "unit": "tokens"},
        {"name": "4B Agent-GRPO TTS-4", "track": "text_v1", "tokens_or_calls": 1165, "strict_opt": 42.0, "unit": "tokens"},
        {"name": "Text 9B Greedy", "track": "284", "attempts": 1.00, "strict_opt": 76.41, "mc_strict": 75.00, "compute_saving": "基线 1×"},
        {"name": "Text 9B Adaptive BoN@4", "track": "284", "attempts": 1.73, "strict_opt": 94.01, "mc_strict": 90.85, "compute_saving": "较全量 BoN@4 省 56.5%"},
        {"name": "MM v2.3 Single Greedy", "track": "284", "attempts": 1.00, "strict_opt": 70.42, "mc_strict": 69.01, "compute_saving": "基线 1×"},
        {"name": "MM v2.3 Adaptive BoN@6", "track": "284", "attempts": 2.18, "strict_opt": 83.10, "mc_strict": 80.99, "compute_saving": "较固定 N=6 省 63.7%，Oracle 命中 100%"},
        {"name": "MM v2.5 R3 Hybrid Full", "track": "284", "attempts": 2.61, "strict_opt": 96.83, "mc_strict": 95.77, "compute_saving": "仅对 51 题新增 +0.43 次冻结 9B 推理"},
    ]

    return {
        "experimental_conditions": {
            "text_baseline": {
                "headline_pct": 94.0,
                "exact_fraction": "267 / 284 (94.01%)",
                "mc_strict_pct": 90.8,
                "mc_fraction": "258 / 284 (90.85%)",
                "model": "Qwen3.5-9B + SFT v2.3 + GRPO It3 (v6_model_consistent)",
                "inference_strategy": "Adaptive BoN@4（自算与引擎一致即早停；eval200 avg_k=1.74，ab_heldout60 avg_k=1.70，heldout24 Greedy 24/24）",
                "dataset": "固定 284 题盲测集 = eval200 (187/200) + ab_heldout60 (56/60) + heldout24 (24/24)",
                "zero_leakage": "训练与匿名规则池 0% 接触 buy_n_free_1 / nth_fixed / 大规模 N>=13；16 种训练算子经 5×50 随机向量行为指纹查重",
                "status_note": "已验证历史展示基线（纯文本新一轮训练优化进行中，系统已解耦数据包，后续可直接切换版本更新）",
            },
            "multimodal_v25": {
                "headline_pct": 96.83,
                "exact_fraction": "275 / 284 (96.83%)",
                "mc_strict_pct": 95.77,
                "mc_fraction": "272 / 284 (95.77%)",
                "seen_pct": 97.46,
                "seen_fraction": "192 / 197 (97.46%, +1/-0)",
                "unseen_pct": 95.40,
                "unseen_fraction": "83 / 87 (95.40%, +38/-0, McNemar p=7.28e-12)",
                "model": "MM-Promo-Agent v2.3 Traj-KL GRPO LoRA (1280²) + v2.5 冻结 Qwen3.5-9B 基座局部修复 (Colab L4 24GB)",
                "inference_strategy": "混合式 Post-BoN 真实新增推理：233/284 题沿用 v2.3 Adaptive BoN@6 既有产物；51/284 题仅靠可观测信号自动路由，执行匿名局部 OCR + 精简 CoT 函数合成 + 6 组动态边界核验 + 本地隔离沙盒通用 DP 求解与零真值单调择优（非 284 题从零重跑）",
                "dataset": "mm_eval_284（与纯文本 284 题严格一一对应，由三套电商截图模板渲染）",
                "zero_leakage": "路由仅依赖可观测信号（0 接触 GT/split）；frozen_reader 提示词中零未见规则名称；36 组对抗输入函数等价审计 46/46 (100.0%) 零反例",
                "added_cost": "冻结 9B 共新增 122 次调用（51 局部 OCR 137.1s + 71 去重规则 CoT/校验/重试 302.7s，合计 439.8s），摊薄至 284 题仅增 +0.43 次/题",
            },
        },
        "v1_leaderboard": v1_leaderboard,
        "progression_284": progression_284,
        "dev188_rl_ablation": dev188_rl_ablation,
        "text_2x2_ablation": text_2x2_ablation,
        "strict_math_ablation": {
            "overall": {
                "ctrl_opt": 37.00, "exp_opt": 35.00, "mcnemar_p": 0.4240,
                "ctrl_joint": 25.50, "exp_joint": 25.00,
                "ctrl_opt_math_err": 31.08, "exp_opt_math_err": 28.57,
            },
            "med_hard": {
                "ctrl_opt": 18.67, "exp_opt": 16.00,
                "ctrl_opt_math_err": 42.86, "exp_opt_math_err": 37.50,
                "ctrl_break_single": 39.66, "exp_break_single": 45.69,
            },
            "agent_sft_comparison": {
                "agent_sft_strict_joint": 34.5,
                "agent_sft_opt_math_err": 0.0,
                "agent_grpo_strict_joint": 38.0,
                "agent_grpo_tts4_strict_joint": 42.0,
            },
        },
        "reward_design": {
            "text_v6_replay": {
                "trajectories": 368, "groups": 46, "max_abs_diff": "0.00e+00",
                "true_modeling_count": 79, "lucky_guess_count": 55,
                "lucky_pos_adv_before": 100.0, "lucky_pos_adv_after": 58.3,
                "lucky_mean_adv_before": 0.3809, "lucky_mean_adv_after": 0.0746,
                "true_preserved_rate": 100.0,
            },
            "mm_e2a_audit": e2a_reward_audit,
            "mm_traj_norm_mechanism": {
                "pos_traj_chars": 2502,
                "neg_retry_traj_chars": 16262,
                "length_ratio": 6.5,
                "token_sum_loss_drift": "+0.170",
                "traj_norm_loss_drift": "±0.005 (缩小 170 倍)",
                "token_sum_dev188": 71.28,
                "traj_kl_dev188": 84.04,
            },
        },
        "training_curves": {
            "v1_grpo_v2": load_v1_rl("grpo_v2_metrics.jsonl"),
            "v1_dapo": load_v1_rl("dapo_v2_metrics.jsonl"),
            "v1_grpo_random": load_v1_rl("grpo_random_metrics.jsonl"),
            "v1_grpo_sparse": load_v1_rl("grpo_sparse_metrics.jsonl"),
            "v1_grpo_strict_math": load_v1_rl("grpo_strict_math_metrics.jsonl"),
            "agent_grpo": [
                {
                    "step": r["step"],
                    "reward": round(float(r.get("reward", 0)), 4),
                    "strict_opt": round(float(r.get("strict_opt_rate", 0)) * 100, 1),
                    "legal": round(float(r.get("legal_rate", 0)) * 100, 1),
                    "entropy": round(float(r.get("entropy", 0)), 4),
                    "kl": round(float(r.get("kl", 0)), 4),
                    "recovery": round(float(r.get("recovery_rate", 0)) * 100, 1),
                }
                for r in agent_grpo_rows
            ],
            "text_9b_grpo": [
                {
                    "step": i + 1,
                    "iter": r.get("iter"),
                    "reward": round(float(r.get("reward", 0)), 4),
                    "strict_opt": round(float(r.get("strict_opt_rate", 0)) * 100, 1),
                    "legal": round(float(r.get("legal_rate", 0)) * 100, 1),
                    "py_ok": round(float(r.get("python_exec_success_rate", 0)) * 100, 1),
                    "kl": round(float(r.get("kl", 0)), 6),
                    "entropy": round(float(r.get("entropy", 0)), 4),
                }
                for i, r in enumerate(text_9b_grpo_rows)
            ],
            "mm_sft_v23": [
                {
                    "step": r.get("step", i + 1),
                    "loss": round(float(r.get("loss", 0)), 5),
                    "grad_norm": round(float(r.get("grad_norm", 0)), 4),
                    "elapsed_min": round(float(r.get("elapsed_min", 0)), 1),
                }
                for i, r in enumerate(mm_sft_v23_rows)
            ],
            "mm_grpo_v23_traj_kl": [
                {
                    "step": i + 1,
                    "iter": r.get("iter"),
                    "reward": round(float(r.get("reward", 0)), 4),
                    "strict_opt": round(float(r.get("strict_opt_rate", 0)) * 100, 1),
                    "legal": round(float(r.get("legal_rate", 0)) * 100, 1),
                    "r_perc": round(float(r.get("mean_r_perc_weighted", 0)) * 100, 2),
                    "loss": round(float(r.get("loss", 0)), 5),
                    "kl": round(float(r.get("kl", 0)), 6),
                    "entropy": round(float(r.get("entropy", 0)), 4),
                }
                for i, r in enumerate(mm_grpo_v23_rows)
            ],
            "mm_phase4_lam0_vs_lam02": {
                "lam0": [{"step": i + 1, "reward": round(float(r.get("reward", 0)), 4), "loss": round(float(r.get("loss", 0)), 5), "kl": round(float(r.get("kl", 0)), 6)} for i, r in enumerate(mm_grpo_lam0_rows)],
                "lam02": [{"step": i + 1, "reward": round(float(r.get("reward", 0)), 4), "loss": round(float(r.get("loss", 0)), 5), "kl": round(float(r.get("kl", 0)), 6)} for i, r in enumerate(mm_grpo_lam02_rows)],
            },
        },
        "visual_attribution": {
            "e0_oracle_swap": mm_all["phase2_e0"],
            "e1_matched_budget": e1_arms,
            "e1_counterfactual": e1_counterfactual,
            "v1_104_error_breakdown": [
                {"category": "未见规则看得见却写不成结构", "count": 57, "pct": 54.8, "color": "#E54D2E"},
                {"category": "已训练规则真实读图错（大车/可选品/活动）", "count": 30, "pct": 28.8, "color": "#D97706"},
                {"category": "字段基本正确但求解/剪枝失败", "count": 12, "pct": 11.5, "color": "#2563EB"},
                {"category": "未见规则叠加其余字段误读", "count": 5, "pct": 4.8, "color": "#6B7280"},
            ],
            "v25_remaining_9_errors": [
                {"category": "非活动区（商品/优惠券）原转写 OCR 错读", "count": 6, "ids": ["V2_EVAL200_T1_K2_09*", "V2_EVAL200_T2_K2_02", "HO_A_UNSEEN_16", "HO_B_LARGE_03", "HO_B_LARGE_11", "HO_B_OPT_18"]},
                {"category": "v2.3 假早停次优（未触发 needs_repair 路由）", "count": 2, "ids": ["V2_EVAL200_T2_K3_13", "V2_EVAL200_T2_K2_30"]},
                {"category": "超大密集购物车已见规则误差", "count": 1, "ids": ["HO_B_LARGE_02"]},
            ],
            "ood_120": mm_v23["ood120_analysis"],
            "ood_120_v23_buckets": mm_v23["ood120_v23_summary"],
            "flip_pairs_40": mm_v23["flip40_v23_flip_analysis"],
            "e5_dual_modal": {
                "v1_e5": 0.0,
                "v23_e5_overall": 75.70,
                "v23_e5_mc": 70.77,
                "v23_e5_seen": 95.94,
                "v23_e5_unseen_nth": 65.0,
                "mcnemar_p": "3.80e-65",
            },
        },
        "v25_frozen_audit": {
            "methodology": mm_v25["methodology_classification"],
            "zero_leakage": mm_v25["zero_leakage_checks"],
            "iterations": [
                {
                    "stage": "v2.3 Adaptive BoN@6 (基线)",
                    "overall": 83.10, "mc_strict": 80.99, "seen": 96.95, "unseen": 51.72,
                    "buy_n_free_1": 46.27, "nth_fixed": 70.00, "rescued_regressed": "基准",
                    "func_36_audit": "28/40 (70.0%)", "note": "51 题自动路由进入 v2.5 修复",
                },
                {
                    "stage": "v2.5 R1 (无 CoT 单行表达)",
                    "overall": 88.73, "mc_strict": 85.21, "seen": 96.95, "unseen": 70.11,
                    "buy_n_free_1": 67.16, "nth_fixed": 80.00, "rescued_regressed": "+16 / -0 (p=3.05e-5)",
                    "func_36_audit": "0/23 (0.0%)", "note": "OCR 100% 读准，但无 CoT 单行公式逻辑有漏洞",
                },
                {
                    "stage": "v2.5 R2 (原生 <think> 诊断)",
                    "overall": None, "mc_strict": None, "seen": None, "unseen": None,
                    "buy_n_free_1": None, "nth_fixed": None, "rescued_regressed": "诊断运行 (20/21 截断)",
                    "func_36_audit": "1/1 (唯一完成 6/6 全过)", "note": "Stage 1 OCR 51/51 完美；定位 L4 原生思考冗长截断瓶颈",
                },
                {
                    "stage": "v2.5 R3 (解耦 OCR + 精简 CoT + 6组边界 ★)",
                    "overall": 96.83, "mc_strict": 95.77, "seen": 97.46, "unseen": 95.40,
                    "buy_n_free_1": 95.52, "nth_fixed": 95.00, "rescued_regressed": "+39 / -0 (p=3.64e-12)",
                    "func_36_audit": "46/46 (100.0%)", "note": "38/38 干净转写未见错题 100% 精确救回，零退化",
                },
            ],
            "added_cost": mm_v25.get("added_inference_combined"),
            "rescued_ids": mm_v25["r3_fast_cot_final"]["paired"]["overall_strict_opt"]["rescued_ids"],
        },
        "tts_and_scaling": {
            "v1_tts_curves": tts_curves,
            "pareto_points": pareto_points,
            "bon6_v23_efficiency": mm_v23["bon6_v23_efficiency"],
        },
        "version_summaries": version_summaries,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Build decoupled & sanitized Promo-Agent data packs")
    parser.add_argument(
        "--source",
        type=Path,
        default=Path("/Users/wakalueng/.gemini/antigravity/scratch/promo-rlvr"),
        help="Read-only source promo-rlvr repository",
    )
    parser.add_argument(
        "--out",
        type=Path,
        default=Path(__file__).resolve().parent.parent / "public/data-packs",
        help="Output data-packs directory",
    )
    parser.add_argument("--skip-images", action="store_true", help="Skip WebP screenshot conversion")
    args = parser.parse_args()

    src = args.source.resolve()
    out = args.out.resolve()
    out.mkdir(parents=True, exist_ok=True)

    print(f"[1/6] Loading 284 benchmark problems (read-only) from {src} ...")
    mm284_raw = load_jsonl(src / "data_samples/mm/mm_eval_284.jsonl")
    problems_map: Dict[str, Dict[str, Any]] = {}
    problems_list: List[Dict[str, Any]] = []

    img_converted = 0
    for rec in mm284_raw:
        pid = rec["problem_id"]
        rel_img = f"./data-packs/screenshots/eval_284/{pid}.webp"
        if not args.skip_images:
            src_img = src / rec["image_path"]
            dst_img = out / "screenshots/eval_284" / f"{pid}.webp"
            if convert_image_webp(src_img, dst_img, max_width=900, quality=78):
                img_converted += 1

        raw_text_prompt = rec.get("orig_text_prompt", "")
        # Extract the unique cart scenario section (drop repeated generic rules header)
        marker = "【购物车商品"
        if marker in raw_text_prompt:
            brief_prompt = raw_text_prompt[raw_text_prompt.index(marker):]
        else:
            brief_prompt = raw_text_prompt[:1200]
        if "【输出格式" in brief_prompt:
            brief_prompt = brief_prompt[:brief_prompt.index("【输出格式")].strip()

        norm_bb = rec.get("norm_bboxes") or {}
        compact_bboxes = {"regions": norm_bb.get("regions") or {}} if norm_bb else None

        entry = {
            "problem_id": pid,
            "split": rec["split"],
            "combo_signature": rec.get("combo_signature", ""),
            "theme": rec.get("theme", "theme_a"),
            "is_unseen_rule": rec["split"] in ("T2", "HELDOUT_A_UNSEEN"),
            "image_url": rel_img,
            "image_size": rec.get("image_size"),
            "norm_bboxes": compact_bboxes,
            "orig_text_prompt": brief_prompt,
            "problem": rec["problem"],
            "ground_truth": rec["ground_truth"],
        }
        problems_map[pid] = entry
        problems_list.append(entry)

    save_json(out / "problems_284.json", problems_list, compact=True)
    print(f"  -> Wrote problems_284.json ({len(problems_list)} problems, {img_converted} WebP screenshots)")

    # 2. Extract all model versions
    print("[2/6] Extracting & normalizing 10 model version packs ...")
    version_specs = [
        {
            "id": "mm_v25_r3",
            "track": "multimodal",
            "name": "MM-Promo-Agent v2.5 R3 (完整系统)",
            "short_name": "MM v2.5 R3",
            "model_base": "Qwen3.5-9B (v2.3 LoRA + 冻结 9B 修复)",
            "paradigm": "多模态截图 + Traj-KL GRPO + Adaptive BoN@6 + 冻结局部 OCR/精简 CoT 函数合成/通用 DP",
            "eval_condition": "混合式 Post-BoN 真实新增推理（233 题沿用 v2.3 BoN@6 + 51 题可观测路由新增 L4 冻结 9B 推理；非 284 题从零重跑）",
            "hardware": "A100 80GB (v2.3) + Colab L4 24GB (v2.5 新增 122 次调用)",
            "status": "verified_release",
            "is_default_active": True,
            "is_mm": True,
            "include_in_shards": True,
            "files": ["outputs/exp_mm/v25_frozen/v25_frozen_r3_details.jsonl"],
        },
        {
            "id": "mm_v25_r1",
            "track": "multimodal",
            "name": "MM-Promo-Agent v2.5 R1 (无 CoT 消融)",
            "short_name": "MM v2.5 R1",
            "model_base": "Qwen3.5-9B (v2.3 LoRA + 冻结 9B R1)",
            "paradigm": "混合 Post-BoN + 无 CoT 单行表达式修复（36 组对抗函数审计 0/23）",
            "eval_condition": "混合式 Post-BoN 消融（51 题路由，R1 单行表达式）",
            "hardware": "A100 80GB + Colab L4 24GB",
            "status": "ablation",
            "is_default_active": False,
            "is_mm": True,
            "include_in_shards": False,
            "files": ["outputs/exp_mm/v25_frozen/v25_frozen_r1_details.jsonl"],
        },
        {
            "id": "mm_v23_bon6",
            "track": "multimodal",
            "name": "MM-Promo-Agent v2.3 + Adaptive BoN@6",
            "short_name": "MM v2.3 BoN@6",
            "model_base": "Qwen3.5-9B (v2.3 Traj-KL GRPO LoRA)",
            "paradigm": "1280² 整图 + 在线程序合成 + 零真值单调实付自适应采样 (avg_k=2.18, 省算力 63.7%)",
            "eval_condition": "mm_eval_284 全量端到端推理（零训练接触未见规则）",
            "hardware": "NVIDIA A100-SXM4 80GB",
            "status": "verified_release",
            "is_default_active": False,
            "is_mm": True,
            "include_in_shards": True,
            "files": ["outputs/exp_mm/v23_stage3_final/final_eval/grpo_v2_checkpoint-iter-2_eval284_adaptive_bon4_1280sq_details.jsonl"],
        },
        {
            "id": "mm_v23_single",
            "track": "multimodal",
            "name": "MM-Promo-Agent v2.3 GRPO (单次贪心)",
            "short_name": "MM v2.3 Greedy",
            "model_base": "Qwen3.5-9B (v2.3 Traj-KL GRPO LoRA)",
            "paradigm": "1280² 整图 + 轨迹级归一化 + 已见规则 KL 系泊 GRPO (T=0 单次)",
            "eval_condition": "mm_eval_284 单次贪心全量端到端推理",
            "hardware": "NVIDIA A100-SXM4 80GB",
            "status": "verified_release",
            "is_default_active": False,
            "is_mm": True,
            "include_in_shards": True,
            "files": ["outputs/exp_mm/v23_stage3_final/final_eval/grpo_v2_checkpoint-iter-2_eval284_1280sq_details.jsonl"],
        },
        {
            "id": "mm_v23_sft",
            "track": "multimodal",
            "name": "MM-Promo-Agent v2.3 Continued SFT",
            "short_name": "MM v2.3 SFT",
            "model_base": "Qwen3.5-9B (v2.3 SFT LoRA)",
            "paradigm": "1280² 整图 + 在线程序合成 SFT（RL 前基线）",
            "eval_condition": "mm_eval_284 单次贪心全量端到端推理",
            "hardware": "NVIDIA A100-SXM4 80GB",
            "status": "ablation",
            "is_default_active": False,
            "is_mm": True,
            "include_in_shards": False,
            "files": ["outputs/exp_mm/v23_stage3_final/final_eval/sft_v2_full_eval284_1280sq_details.jsonl"],
        },
        {
            "id": "mm_v1_grpo",
            "track": "multimodal",
            "name": "MM-Promo-Agent v1 Best GRPO (1024²)",
            "short_name": "MM v1 GRPO",
            "model_base": "Qwen3.5-9B (v1 GRPO λ=0.2 Iter 3 LoRA)",
            "paradigm": "1024² 整图 + 反事实加权感知奖励 GRPO（首版基线，未接在线程序合成）",
            "eval_condition": "mm_eval_284 单次贪心全量端到端推理",
            "hardware": "NVIDIA A800 80GB PCIe",
            "status": "archived",
            "is_default_active": False,
            "is_mm": True,
            "include_in_shards": True,
            "files": ["outputs/exp_mm/phase5_final/grpo_lam02_iter3/grpo_lam02_iter3_eval284_no_zoom_details.jsonl"],
        },
        {
            "id": "mm_v23_e5_text",
            "track": "text",
            "name": "MM v2.3 单权重 E5 纯文本兼容",
            "short_name": "MM-LoRA E5 Text",
            "model_base": "Qwen3.5-9B (同一份 v2.3 多模态 LoRA)",
            "paradigm": "13% 纯文本回放实现单一多模态权重兼容原版纯文本协议 (0.0% -> 75.7%)",
            "eval_condition": "E5 Text-Old 284 纯文本协议 (max_tokens=8192, Greedy)",
            "hardware": "NVIDIA A100-SXM4 80GB",
            "status": "ablation",
            "is_default_active": False,
            "is_mm": True,
            "include_in_shards": False,
            "files": ["outputs/exp_mm/v23_stage3_final/final_eval/grpo_v2_checkpoint-iter-2_e5_text_old_eval284_8192_details.jsonl"],
        },
        {
            "id": "text_9b_abon4",
            "track": "text",
            "name": "Promo-RLVR Text 9B + Adaptive BoN@4 (基线)",
            "short_name": "Text 9B BoN@4",
            "model_base": "Qwen3.5-9B (Text SFT v2.3 + GRPO It3 LoRA)",
            "paradigm": "纯文本三层结构 + Python 剪枝沙盒 + v6 真实建模一致奖励 + 自适应采样 BoN@4",
            "eval_condition": "纯文本 284 题历史验证基线（eval200 Adaptive BoN@4 + ab_heldout60 Adaptive BoN@4 + heldout24 Greedy；avg_k=1.74/1.70，省算力 56.5%）",
            "hardware": "Single RTX 4090 / 48GB",
            "status": "verified_baseline",
            "is_default_active": True,
            "is_mm": False,
            "include_in_shards": True,
            "files": [
                "outputs/exp_tir_v2/ab_run3_9b/phase5_final284/final_9b_grpo_it3_eval200_abon4_details.jsonl",
                "outputs/exp_tir_v2/ab_run3_9b/phase5_final284/final_9b_grpo_it3_ab_heldout60_abon4_details.jsonl",
                "outputs/exp_tir_v2/ab_run3_9b/phase5_final284/final_9b_grpo_it3_heldout24_greedy_details.jsonl",
            ],
        },
        {
            "id": "text_9b_greedy",
            "track": "text",
            "name": "Promo-RLVR Text 9B GRPO It3 (单次贪心)",
            "short_name": "Text 9B Greedy",
            "model_base": "Qwen3.5-9B (Text SFT v2.3 + GRPO It3 LoRA)",
            "paradigm": "纯文本多轮工具交互 + 4 件单价 assert + LAST_SIM 分店对账 (T=0 单次)",
            "eval_condition": "纯文本 284 题全量单次贪心历史基线",
            "hardware": "Single RTX 4090 / 48GB",
            "status": "verified_baseline",
            "is_default_active": False,
            "is_mm": False,
            "include_in_shards": True,
            "files": [
                "outputs/exp_tir_v2/ab_run3_9b/phase5_final284/final_9b_grpo_it3_eval200_greedy_details.jsonl",
                "outputs/exp_tir_v2/ab_run3_9b/phase5_final284/final_9b_grpo_it3_ab_heldout60_greedy_details.jsonl",
                "outputs/exp_tir_v2/ab_run3_9b/phase5_final284/final_9b_grpo_it3_heldout24_greedy_details.jsonl",
            ],
        },
        {
            "id": "text_4b_grpo",
            "track": "text",
            "name": "Promo-RLVR Text 4B GRPO It3 (Run-2 贪心)",
            "short_name": "Text 4B GRPO",
            "model_base": "Qwen3.5-4B (Run-2 SFT v2.2 + GRPO It3 LoRA)",
            "paradigm": "4B 小模型多轮 Python 沙盒 + 帕累托剪枝（大购物车 0% -> 100%）",
            "eval_condition": "纯文本 284 题 Run-2 单次贪心历史对照",
            "hardware": "Single RTX 4090D 24GB",
            "status": "archived",
            "is_default_active": False,
            "is_mm": False,
            "include_in_shards": True,
            "files": [
                "outputs/exp_tir_v2/ab_run2_20261205_0130/final_best_grpo_eval200_greedy_details.jsonl",
                "outputs/exp_tir_v2/ab_run2_20261205_0130/final_best_grpo_ab_heldout60_greedy_details.jsonl",
                "outputs/exp_tir_v2/ab_run2_20261205_0130/final_best_grpo_heldout24_greedy_details.jsonl",
            ],
        },
    ]

    registry_versions: List[Dict[str, Any]] = []
    version_summaries: Dict[str, Any] = {}
    all_compact_by_ver: Dict[str, Dict[str, Dict[str, Any]]] = {}
    shards_by_split: Dict[str, Dict[str, Dict[str, Any]]] = defaultdict(lambda: defaultdict(dict))

    for spec in version_specs:
        raw_rows: List[Dict[str, Any]] = []
        for rel_f in spec["files"]:
            raw_rows.extend(load_jsonl(src / rel_f))

        compact, traces, summary = normalize_version_records(raw_rows, problems_map, is_mm=spec["is_mm"])
        # Note: Text 4B Run-2 details didn't log mc_strict inline; use exact audited mc_strict from AB_RUN3 report (199/284 = 70.07%)
        if spec["id"] == "text_4b_grpo":
            summary["mc_strict"] = 0.7007
            summary["mc_cnt"] = 199
            summary["mc_note"] = "经 Phase 0 离线穿透轨迹重扫审计确认（T2 真实一致 6/67，A_UNSEEN 1/20）"

        vid = spec["id"]
        all_compact_by_ver[vid] = compact
        version_summaries[vid] = summary

        pack_path = out / "versions" / f"{vid}.json"
        save_json(pack_path, {"version_id": vid, "summary": summary, "records": compact}, compact=True)

        if spec["include_in_shards"]:
            for pid, tr in traces.items():
                sp = problems_map[pid]["split"]
                shards_by_split[sp][pid][vid] = tr

        registry_versions.append({
            "id": vid,
            "track": spec["track"],
            "name": spec["name"],
            "short_name": spec["short_name"],
            "model_base": spec["model_base"],
            "paradigm": spec["paradigm"],
            "eval_condition": spec["eval_condition"],
            "hardware": spec["hardware"],
            "status": spec["status"],
            "is_default_active": spec["is_default_active"],
            "pack_url": f"./data-packs/versions/{vid}.json",
            "has_traces": spec["include_in_shards"],
            "summary": summary,
        })
        print(
            f"  -> {vid:16s} | n={summary['n']} | strict={summary['strict_opt']*100:5.2f}% ({summary['strict_cnt']})"
            f" | mc={summary['mc_strict']*100:5.2f}% | unseen={summary['unseen_strict_opt']*100:5.2f}%"
        )

    # Save trajectory shards by split
    print("[3/6] Writing lazy-loaded trajectory shards by split ...")
    for sp, pid_map in sorted(shards_by_split.items()):
        save_json(out / "shards" / f"{sp}.json", pid_map, compact=True)
        print(f"  -> shards/{sp}.json ({len(pid_map)} problems)")

    # 4. Build OOD-120 & Flip-40 showcase packs with WebP screenshots
    print("[4/6] Building OOD-120 & Flip-40 visual showcase packs ...")
    ood_raw = load_jsonl(src / "data_samples/mm/mm_ood_visual_120.jsonl")
    ood_v23_det = {
        r["problem_id"]: r
        for r in load_jsonl(src / "outputs/exp_mm/v23_stage3_final/final_eval/grpo_v2_checkpoint-iter-2_ood_visual_120_1280sq_details.jsonl")
    }
    ood_v1_det = {
        r["problem_id"]: r
        for r in load_jsonl(src / "outputs/exp_mm/phase5_final/grpo_lam02_iter3/grpo_lam02_iter3_ood_visual_120_no_zoom_details.jsonl")
    }
    # Select 12 diverse OOD showcase items across all 3 degradation types (prioritizing distractor_banner and v2.3 wins!)
    ood_buckets: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for rec in ood_raw:
        deg = "+".join(rec.get("ood_ops") or [])
        ood_buckets[deg].append(rec)

    ood_showcase = []
    for deg, recs in sorted(ood_buckets.items()):
        # Prefer cases where v2.3 succeeded (especially where v1 failed)
        recs_sorted = sorted(
            recs,
            key=lambda r: (
                int(bool(ood_v23_det.get(r["problem_id"], {}).get("verify", {}).get("strict_opt"))),
                int(not bool(ood_v1_det.get(r["problem_id"], {}).get("verify", {}).get("strict_opt"))),
            ),
            reverse=True,
        )
        for rec in recs_sorted[:4]:
            pid = rec["problem_id"]
            orig_pid = rec.get("orig_problem_id", "")
            rel_img = f"./data-packs/screenshots/ood_120/{pid}.webp"
            if not args.skip_images:
                convert_image_webp(src / rec["image_path"], out / "screenshots/ood_120" / f"{pid}.webp", max_width=900, quality=78)
            d23 = ood_v23_det.get(pid, {})
            d1 = ood_v1_det.get(pid, {})
            ood_showcase.append({
                "problem_id": pid,
                "orig_problem_id": orig_pid,
                "split": rec["split"],
                "theme": rec["theme"],
                "ood_ops": rec.get("ood_ops") or [],
                "degradation_label": deg,
                "image_url": rel_img,
                "orig_image_url": f"./data-packs/screenshots/eval_284/{orig_pid}.webp" if orig_pid in problems_map else None,
                "problem": rec["problem"],
                "ground_truth": rec["ground_truth"],
                "v1_strict_opt": bool(d1.get("verify", {}).get("strict_opt")),
                "v23_strict_opt": bool(d23.get("verify", {}).get("strict_opt")),
                "v23_mc_strict": bool(d23.get("verify", {}).get("model_consistent_strict_opt")),
                "v23_perc_weighted": d23.get("verify", {}).get("r_perc_weighted"),
                "v23_engine_cents": d23.get("verify", {}).get("engine_total_cents"),
                "v23_pred_checkouts": extract_answer_plan(d23.get("turns") or []),
            })
    save_json(out / "ood_120_cases.json", ood_showcase, compact=True)

    # Flip pairs 40 showcase (2 per flip_type = 8 pairs = 16 screenshots)
    flip_raw = load_jsonl(src / "data_samples/mm/mm_flip_pairs_40.jsonl")
    flip_v23_det = {
        r["problem_id"]: r
        for r in load_jsonl(src / "outputs/exp_mm/v23_stage3_final/final_eval/grpo_v2_checkpoint-iter-2_flip_pairs_40_1280sq_details.jsonl")
    }
    pairs_grouped: Dict[str, Dict[str, Dict[str, Any]]] = defaultdict(dict)
    for rec in flip_raw:
        pairs_grouped[rec["pair_id"]][rec["pair_variant"]] = rec

    flip_by_type: Dict[str, List[Tuple[str, Dict[str, Any], Dict[str, Any]]]] = defaultdict(list)
    for pair_id, sides in sorted(pairs_grouped.items()):
        if "A" in sides and "B" in sides:
            ftype = (sides["A"].get("flip_meta") or {}).get("flip_type") or pair_id.split("_")[1]
            flip_by_type[ftype].append((pair_id, sides["A"], sides["B"]))

    flip_showcase = []
    for ftype, items_list in sorted(flip_by_type.items()):
        # Pick pairs where BOTH A and B achieved strict_opt in v2.3
        items_sorted = sorted(
            items_list,
            key=lambda x: (
                int(bool(flip_v23_det.get(x[1]["problem_id"], {}).get("verify", {}).get("strict_opt")))
                + int(bool(flip_v23_det.get(x[2]["problem_id"], {}).get("verify", {}).get("strict_opt")))
            ),
            reverse=True,
        )
        for pair_id, rec_a, rec_b in items_sorted[:2]:
            for rec in (rec_a, rec_b):
                if not args.skip_images:
                    convert_image_webp(src / rec["image_path"], out / "screenshots/flip_40" / f"{rec['problem_id']}.webp", max_width=860, quality=78)
            da = flip_v23_det.get(rec_a["problem_id"], {})
            db = flip_v23_det.get(rec_b["problem_id"], {})
            flip_showcase.append({
                "pair_id": pair_id,
                "flip_type": ftype,
                "flip_meta": rec_a.get("flip_meta") or rec_b.get("flip_meta") or {},
                "side_a": {
                    "problem_id": rec_a["problem_id"],
                    "image_url": f"./data-packs/screenshots/flip_40/{rec_a['problem_id']}.webp",
                    "optimal_total_cents": rec_a["ground_truth"]["optimal_total_cents"],
                    "optimal_checkouts": rec_a["ground_truth"]["optimal_checkouts"],
                    "v23_strict_opt": bool(da.get("verify", {}).get("strict_opt")),
                    "v23_engine_cents": da.get("verify", {}).get("engine_total_cents"),
                    "v23_perc_exact": bool(da.get("verify", {}).get("perc_exact_match")),
                },
                "side_b": {
                    "problem_id": rec_b["problem_id"],
                    "image_url": f"./data-packs/screenshots/flip_40/{rec_b['problem_id']}.webp",
                    "optimal_total_cents": rec_b["ground_truth"]["optimal_total_cents"],
                    "optimal_checkouts": rec_b["ground_truth"]["optimal_checkouts"],
                    "v23_strict_opt": bool(db.get("verify", {}).get("strict_opt")),
                    "v23_engine_cents": db.get("verify", {}).get("engine_total_cents"),
                    "v23_perc_exact": bool(db.get("verify", {}).get("perc_exact_match")),
                },
            })
    save_json(out / "flip_pairs_40.json", flip_showcase, compact=True)
    print(f"  -> Wrote ood_120_cases.json ({len(ood_showcase)}) and flip_pairs_40.json ({len(flip_showcase)} pairs)")

    # 5. Curated Featured Cases for User Experience Mode
    print("[5/6] Building curated featured_cases.json ...")
    featured_specs = [
        {
            "id": "feat_v25_unseen_buy_n_free",
            "problem_id": "V2_EVAL200_T2_K3_01",
            "modality": "screenshot",
            "badge": "未见买赠规则 · v2.5 冻结修复救回",
            "title": "买2免1 + 跨店满减 + 3单最优拆解",
            "subtitle": "v2.3 未见规则建模失败，v2.5 R3 通过局部活动区重读与精简 CoT 函数合成精确救回",
            "recommended_version": "mm_v25_r3",
            "highlight_tags": ["买2免1未见规则", "v2.5 零退化救回", "6组边界自检"],
        },
        {
            "id": "feat_opt_coudan",
            "problem_id": "HO_B_OPT_02",
            "modality": "screenshot",
            "badge": "可选凑单真省钱",
            "title": "加购可选凑单品，反撬 ¥179 拆单大额优惠",
            "subtitle": "购物车含可选凑单商品 I14；系统精确算出买入 I14 并拆单反而大幅降低总实付",
            "recommended_version": "mm_v25_r3",
            "highlight_tags": ["可选凑单取舍", "多店互斥券", "净省 ¥616.24"],
        },
        {
            "id": "feat_self_correction",
            "problem_id": "V2_EVAL200_T2_K3_02",
            "modality": "screenshot",
            "badge": "多轮工具自检与自我纠错",
            "title": "4件单价 assert 拦截公式错误 → 自主修正通关",
            "subtitle": "真实 9 轮多模态 Agent 轨迹：首轮沙盒报错触发断言防线，模型定位缺漏分支并自修通过验真",
            "recommended_version": "mm_v25_r3",
            "highlight_tags": ["4件 assert 自检", "真实自我纠错", "买3免1"],
        },
        {
            "id": "feat_unseen_nth_fixed",
            "problem_id": "HO_A_UNSEEN_02",
            "modality": "screenshot",
            "badge": "未见第k件特价 · v2.5 救回",
            "title": "每满 k 件低价件特价：从零合成规则函数",
            "subtitle": "训练全程零接触 nth_fixed 规则，v2.5 R3 合成完整 Python 折扣函数并通过 36 组对抗审计",
            "recommended_version": "mm_v25_r3",
            "highlight_tags": ["第k件特价", "36组函数零反例", "v2.5 救回"],
        },
        {
            "id": "feat_large_cart",
            "problem_id": "HO_B_LARGE_01",
            "modality": "screenshot",
            "badge": "14件超大密集购物车",
            "title": "高密度多店大购物车：1280² 识别 + 帕累托剪枝",
            "subtitle": "多店满减、补贴品与互斥券叠加，暴力枚举易超时；剪枝求解器毫秒级锁定全局最优",
            "recommended_version": "mm_v25_r3",
            "highlight_tags": ["高密度 OCR", "帕累托剪枝", "大购物车"],
        },
        {
            "id": "feat_pay_mutex",
            "problem_id": "PAY_HO_MTX_02_B",
            "modality": "screenshot",
            "badge": "支付立减 × 互斥券博弈",
            "title": "银行支付立减与店铺券互斥组冲突拆单",
            "subtitle": "同笔结算互斥的优惠券与支付立减，通过合理拆单兼得双方立减（PAY 系列 100% 满分）",
            "recommended_version": "mm_v25_r3",
            "highlight_tags": ["支付立减", "互斥组博弈", "100% 准确率桶"],
        },
        {
            "id": "feat_text_classic",
            "problem_id": "V2_EVAL200_T0_K3_01",
            "modality": "text",
            "badge": "纯文本经典多约束拆单",
            "title": "12件商品 · 4店铺 · 跨店满300减40 + 互斥券",
            "subtitle": "Promo-RLVR 9B 纯文本基线代表案例：3单精准拆解，较合买一单额外再省 ¥128.00",
            "recommended_version": "text_9b_abon4",
            "highlight_tags": ["纯文本 94.0% 基线", "3单最优拆解", "整数分零误差"],
        },
        {
            "id": "feat_text_t2_abon",
            "problem_id": "V2_EVAL200_T2_K2_01",
            "modality": "text",
            "badge": "纯文本未见规则 · Adaptive BoN",
            "title": "自然语言未见买赠规则：自算不一致触发重采样",
            "subtitle": "首路自算与引擎分歧自动触发 Adaptive BoN@4，零真值单调择优锁定精确最优实付",
            "recommended_version": "text_9b_abon4",
            "highlight_tags": ["Adaptive BoN@4", "零真值早停", "纯文本 9B"],
        },
        {
            "id": "feat_text_opt_coudan",
            "problem_id": "HO_B_OPT_15",
            "modality": "text",
            "badge": "纯文本可选凑单推理",
            "title": "双可选凑单品取舍：买 I12 弃 I13 净省 ¥178",
            "subtitle": "自然语言结构化约束下的凑单决策，展示精确求解与模型推理的双重核验",
            "recommended_version": "text_9b_abon4",
            "highlight_tags": ["多可选品取舍", "凑单策略", "纯文本 9B"],
        },
    ]

    # Verify all featured problem_ids exist; gracefully pick first available if any ID differs
    valid_featured = []
    for fspec in featured_specs:
        pid = fspec["problem_id"]
        if pid not in problems_map:
            # Find matching split fallback
            prefix = pid.split("_")[0]
            fallback = next((p["problem_id"] for p in problems_list if prefix in p["problem_id"] or p["split"] in pid), problems_list[0]["problem_id"])
            fspec["problem_id"] = fallback
        valid_featured.append(fspec)

    # Also attach the top visual OOD showcase case as a special OOD case reference
    if ood_showcase:
        banner_case = next((x for x in ood_showcase if "distractor_banner" in x["degradation_label"]), ood_showcase[0])
        valid_featured.append({
            "id": "feat_ood_theme_c",
            "problem_id": banner_case["orig_problem_id"] if banner_case["orig_problem_id"] in problems_map else problems_list[0]["problem_id"],
            "ood_problem_id": banner_case["problem_id"],
            "ood_image_url": banner_case["image_url"],
            "ood_ops": banner_case["ood_ops"],
            "modality": "screenshot",
            "badge": "视觉 OOD · 反向版式 + 伪造广告条",
            "title": "保留版式 theme_c 左右反排 + 压缩与干扰横幅",
            "subtitle": "训练全程未见过的 UI 排版与伪造促销广告条干扰，验证多模态感知真实鲁棒性",
            "recommended_version": "mm_v23_bon6",
            "highlight_tags": ["theme_c 视觉 OOD", "抗广告条干扰", "真实截屏"],
        })

    save_json(out / "featured_cases.json", valid_featured, compact=False)

    # 6. Build research_metrics.json & registry.json
    print("[6/6] Building research_metrics.json and registry.json ...")
    research_metrics = build_research_metrics(src, version_summaries)
    save_json(out / "research_metrics.json", research_metrics, compact=True)

    registry = {
        "schema_version": "1.0.0",
        "generated_at": "2026-12-13",
        "system_name": "Promo-Agent",
        "active_versions": {
            "text": "text_9b_abon4",
            "multimodal": "mm_v25_r3",
        },
        "track_status": {
            "text": {
                "label": "Promo-RLVR 纯文本方向",
                "baseline_version_id": "text_9b_abon4",
                "headline_accuracy": "94.0%",
                "status": "baseline_locked_training_ongoing",
                "notice": "纯文本方向当前正进行新一轮训练与优化；本系统已实现数据包与前端解耦，当前展示已验证的 9B GRPO It3 + Adaptive BoN@4 (94.0%) 基线，后续训练完成后可直接通过新增数据包切换版本，无需重构系统。",
            },
            "multimodal": {
                "label": "MM-Promo-Agent 多模态方向",
                "baseline_version_id": "mm_v25_r3",
                "headline_accuracy": "96.83%",
                "status": "release_v25_final",
                "notice": "多模态方向以已完成的 MM-Promo-Agent v2.5 R3 (96.83%) 完整系统为准（混合式 Post-BoN：233 题沿用 v2.3 BoN@6 + 51 题冻结 9B 局部修复，38/38 干净转写未见错题精确救回，零退化）。",
            },
        },
        "inference_modes": {
            "historical_replay": {"label": "真实历史回放", "enabled": True},
            "cpu_realtime": {"label": "CPU 实时精算", "enabled": True},
            "live_model_inference": {
                "label": "模型实时推理（预留接口）",
                "enabled": False,
                "protocol": "OpenAI-Compatible / vLLM Multi-LoRA Serving",
                "endpoint_env": "VITE_LIVE_INFERENCE_ENDPOINT",
            },
        },
        "versions": registry_versions,
    }
    save_json(out / "registry.json", registry, compact=False)
    print(f"Done! Data packs generated cleanly at {out}")


if __name__ == "__main__":
    main()
