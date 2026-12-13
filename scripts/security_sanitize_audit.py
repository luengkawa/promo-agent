#!/usr/bin/env python3
"""
自动化安全与数据脱敏审计脚本

扫描整个 promo-agent 仓库（源码、数据包、文档），确认不存在：
1. 本机绝对路径（/Users/<name>、/root/autodl-tmp 等）
2. 邮箱地址、IPv4 地址、API Key / Token / 私钥片段
3. 意外混入的大体积权重文件（.safetensors / .pt / .bin）
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

SKIP_DIRS = {"node_modules", "dist", ".git", "__pycache__", ".venv", "venv"}
TEXT_EXTS = {".ts", ".tsx", ".js", ".jsx", ".json", ".md", ".py", ".html", ".css", ".yml", ".yaml", ".txt"}
FORBIDDEN_EXTS = {".safetensors", ".pt", ".pth", ".bin", ".ckpt"}

CHECKS = [
    ("local_mac_path", re.compile(r"/Users/[a-zA-Z0-9._-]+")),
    ("autodl_root_path", re.compile(r"/root/autodl-tmp")),
    ("email_address", re.compile(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}")),
    ("secret_token", re.compile(r"\b(?:sk|gho|ghp|hf)_[a-zA-Z0-9]{16,}\b")),
    ("private_key", re.compile(r"BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY")),
    ("ipv4_addr", re.compile(r"\b(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3})\b")),
]

# Allowed literal examples inside the audit/sanitizer scripts themselves
SELF_ALLOW_FILES = {
    "scripts/build_data_pack.py",
    "scripts/security_sanitize_audit.py",
    "docs/DEPLOYMENT.md",
    "package-lock.json",
}


def main() -> int:
    findings = []
    scanned = 0
    for path in ROOT.rglob("*"):
        if any(part in SKIP_DIRS for part in path.parts):
            continue
        if not path.is_file():
            continue
        rel = path.relative_to(ROOT).as_posix()
        if path.suffix.lower() in FORBIDDEN_EXTS:
            findings.append((rel, "forbidden_weight_file", path.suffix))
            continue
        if path.suffix.lower() not in TEXT_EXTS:
            continue
        if rel in SELF_ALLOW_FILES:
            continue
        scanned += 1
        try:
            text = path.read_text(encoding="utf-8", errors="ignore")
        except Exception:
            continue
        for check_name, pat in CHECKS:
            m = pat.search(text)
            if m:
                findings.append((rel, check_name, m.group(0)))

    print(f"[Security Audit] Scanned {scanned} files under {ROOT.name}/")
    if findings:
        print(f"[FAIL] Found {len(findings)} potential sensitive items:")
        for rel, cname, sample in findings[:30]:
            print(f"  - {rel} [{cname}]: {sample}")
        return 1
    print("[PASS] Zero local paths, emails, secrets, internal IPs, or model weights found.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
