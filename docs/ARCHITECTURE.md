# 系统架构与解耦数据包规范（ARCHITECTURE）

## 1. 工程隔离原则

`promo-agent` 为完全独立于原始训练仓库（`promo-rlvr`）的前后端一体化系统工程：
- **零侵入只读边界**：数据构建脚本 `scripts/build_data_pack.py` 仅以只读方式读取原始训练仓库的离线实验产物，绝不修改训练代码、模型权重或正在运行的纯文本训练任务。
- **零 GPU 第一版架构**：第一版采用「静态前端 + 浏览器内 CPU 零浮点精确求解器 + 解耦 JSON/WebP 数据包」，实现 0 托管成本、0 冷启动与毫秒级交互；同时内置 `server/` FastAPI 网关与 `LiveInferenceAdapter` 接口，未来可无缝切换至 vLLM Multi-LoRA 实时 GPU 推理。

---

## 2. 总体架构

```text
+-------------------------------------------------------------------------+
|                    Promo-Agent Web App (React + TS)                     |
|  +-------------------------------+  +--------------------------------+  |
|  |       用户体验模式 (UX)        |  |        算法研究模式 (Lab)        |  |
|  | 截图/文本/自定义 · 交互编辑器    |  | 训练曲线 · 消融 · 视觉归因 · TTS  |  |
|  | 拆单明细 · 凑单建议 · 自纠错轨迹 |  | 同题多版本对比 · 版本热插拔管理   |  |
|  +---------------+---------------+  +----------------+---------------+  |
|                  |                                   |                  |
|  +---------------v---------------+  +----------------v---------------+  |
|  |  Browser CPU Exact Engine     |  |  Decoupled DataPack Service    |  |
|  |  - promoEngine.ts (BigInt分)  |  |  - public/data-packs/registry  |  |
|  |  - exactSolver.ts (DP+SOS)    |  |  - versions/<id>.json (懒加载)  |  |
|  |  - coudanAdvisor.ts           |  |  - shards/<split>.json (轨迹)   |  |
|  +-------------------------------+  +--------------------------------+  |
|                  |                                                      |
|  +---------------v---------------------------------------------------+  |
|  |  LiveInferenceAdapter (预留接口 · OpenAI-Compatible / FastAPI)      |  |
|  +-------------------------------------------------------------------+  |
+-------------------------------------------------------------------------+
```

---

## 3. 解耦模型版本管理与热插拔机制

所有实验结果均通过 `public/data-packs/registry.json` 注册，前端不硬编码任何模型列表：

```text
public/data-packs/
├── registry.json             # 主注册表（active_versions, track_status, versions[]）
├── problems_284.json         # 284 题标准化题面、精确真值与区域坐标
├── featured_cases.json       # 用户体验模式精选案例配置
├── research_metrics.json     # 训练曲线、消融、视觉归因、TTS 与 v2.5 审计汇总
├── ood_120_cases.json        # Visual OOD-120 反向版式代表案例
├── flip_pairs_40.json        # 40 组单字段反事实翻转对代表案例
├── versions/<version_id>.json # 单模型版本 284 题标准化评测包（懒加载）
├── shards/<split>.json       # 按题型分桶的逐轮推理与自纠错轨迹（懒加载）
└── screenshots/              # 压缩优化后的 WebP 截图（eval_284 / ood_120 / flip_40）
```

### 纯文本新一轮训练完成后如何更新展示基线（无需改前端代码）

#### 方式 A：持久化注册（推荐用于正式更新上线）
```bash
python3 scripts/register_model_version.py \
  --id text_9b_run4 \
  --track text \
  --name "Promo-RLVR Text 9B Run-4 (新基线)" \
  --short-name "Text 9B R4" \
  --model-base "Qwen3.5-9B (Run-4 GRPO LoRA)" \
  --paradigm "纯文本新一代 RLVR + Adaptive BoN" \
  --eval-condition "纯文本 284 题盲测" \
  --hardware "Single RTX 4090 / 48GB" \
  --set-active \
  --files /path/to/eval200_details.jsonl /path/to/ab_heldout60_details.jsonl /path/to/heldout24_details.jsonl

npm run audit:security
npm run build
git add public/data-packs && git commit -m "chore: register text_9b_run4 baseline" && git push
```

#### 方式 B：浏览器端即时预览
点击页面右上角 **「版本与数据包」** → 底部 **「热插拔导入新实验数据包」**，直接选择本地 `*_details.jsonl` 或标准数据包 `.json`，浏览器即时完成零真值单调聚合、指标核算并加入同题对比实验室。

---

## 4. CPU 精确计价与求解器一致性保障

- `src/engine/promoEngine.ts`：完全使用整数“分”与 `BigInt` 实现 `ROUND_HALF_UP` 折扣计算，零浮点误差，严格实现三层订单结构（件数类活动 7 种类型 → 店铺券 → 运费 → 跨店满减 → 支付立减）。
- `src/engine/exactSolver.ts`：1:1 复刻 `exact_solver_v2.py` 的店铺分解预计算、望远镜差分券收益上界、四层无损剪枝、惰性帕累托与 `O(1)` SOS-Min 查表。
- `tests/engine.test.ts`：每次构建与 CI 均自动在全部 **284 道基准题**上运行跨语言逐分一致测试（实测 `284/284` 100% 匹配，平均耗时 `3.5 ms/题`）。
