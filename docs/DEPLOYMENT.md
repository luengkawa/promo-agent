# 部署与运维文档（DEPLOYMENT）

本系统采用 `base: './'` 相对路径构建，生成的 `dist/` 纯静态产物可直接部署于任意静态 CDN、对象存储或私有服务器，**无需 GPU、零冷启动、零常驻算力费用**。

---

## 方案一：GitHub Pages 自动化 CI/CD（已配置，免费 + HTTPS）

仓库已内置 `.github/workflows/deploy.yml`：
1. 推送代码到 `main` 分支，GitHub Actions 自动依次执行：
   - `npm ci`
   - `npm test`（含 284/284 引擎逐分一致性校验）
   - `python3 scripts/security_sanitize_audit.py`（数据脱敏与安全扫描）
   - `npm run build`
   - 自动发布 `dist/` 到 GitHub Pages。
2. 在 GitHub 仓库 `Settings -> Pages -> Build and deployment` 选择 `GitHub Actions` 即可自动生效。
3. 公开访问地址：`https://luengkawa.github.io/promo-agent/`

---

## 方案二：国内直连加速免费托管（强烈推荐用于国内面试直链）

若希望在国内运营商网络下获得极速（<200ms 首屏）访问，可直接将同一 GitHub 仓库一键绑定至以下国内友好静态托管平台（无需修改任何代码）：

### 2.1 腾讯云 EdgeOne Pages（免费版支持国内加速节点）
1. 登录腾讯云 EdgeOne Pages 控制台，选择「从 GitHub 导入项目」。
2. 选择本仓库 `promo-agent`：
   - 构建命令：`npm run build`
   - 输出目录：`dist`
   - Node 版本：`22`
3. 部署完成后即可获得国内直连 HTTPS 域名（亦可绑定个人已备案域名）。

### 2.2 阿里云 ESA Pages / OSS + CDN
1. 本地执行 `npm run build` 生成 `dist/`。
2. 上传 `dist/` 全量文件至阿里云 OSS 静态网站 Bucket（或绑定阿里云 ESA Pages 自动构建），默认首页设为 `index.html`。

### 2.3 Cloudflare Pages / Netlify（备选海外 CDN）
- 构建命令：`npm run build`，输出目录：`dist`，零额外配置即可上线。

---

## 方案三：本地 / 私有服务器一体化部署 + 未来 GPU 实时推理接入

当后续需要接入实时 `Qwen3.5-9B` Multi-LoRA GPU 推理服务时，可直接使用仓库自带的 `server/` 网关：

```bash
# 1. 构建前端产物
npm run build

# 2. 启动 vLLM Multi-LoRA Serving（在 GPU 服务器上，共享同一份 9B 基座）
vllm serve Qwen/Qwen3.5-9B \
  --enable-lora \
  --lora-modules \
    promo-rlvr-9b-grpo-it3=/path/to/text_grpo_it3_lora \
    mm-promo-agent-v23-traj-kl=/path/to/mm_v23_grpo_iter2_lora \
  --max-model-len 12288 \
  --port 8001

# 3. 启动 Promo-Agent FastAPI 网关（自动挂载 dist/ 静态页面与 /api/v1/infer）
cd server
pip install -r requirements.txt
export PROMO_VLLM_BASE_URL=http://127.0.0.1:8001
uvicorn app:app --host 0.0.0.0 --port 8080
```

随后在前端点击右上角 **「实时推理接口」**，填入网关 URL 并点击 **「测试 /health 连通性」**，即可将推理模式从「真实历史回放 + CPU 实时精算」无缝扩展为「实时 GPU Multi-LoRA 推理」。

---

## 数据脱敏与安全检查

仓库发布前务必通过内置扫描脚本验证：
```bash
python3 scripts/security_sanitize_audit.py
```
确认输出 `[PASS] Zero local paths, emails, secrets, internal IPs, or model weights found.` 后再推送至公开仓库。
