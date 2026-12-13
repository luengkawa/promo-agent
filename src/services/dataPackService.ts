/**
 * 解耦数据包加载与热插拔模型版本管理服务
 *
 * 所有实验指标、模型版本、轨迹分片均来自 public/data-packs/，与前端组件彻底解耦。
 * 支持：
 *  1. 按需懒加载版本数据包（versions/<id>.json）与轨迹分片（shards/<split>.json）
 *  2. 运行期切换纯文本/多模态默认展示基线版本
 *  3. 浏览器端直接导入新的 *_details.jsonl 或标准数据包 JSON，即时加入对比与回放
 */

import type {
  BenchmarkProblem,
  FeaturedCase,
  ProblemTrace,
  RegisteredVersion,
  RegistryConfig,
  VersionPack,
  VersionRecord,
  VersionSummary,
} from '../types/promo';

const DATA_ROOT = './data-packs';

const versionPackCache = new Map<string, VersionPack>();
const shardCache = new Map<string, Record<string, Record<string, ProblemTrace>>>();
const customTraceMap = new Map<string, Record<string, ProblemTrace>>();

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`加载数据包失败 (${res.status}): ${url}`);
  }
  return res.json() as Promise<T>;
}

export async function loadRegistry(): Promise<RegistryConfig> {
  return fetchJson<RegistryConfig>(`${DATA_ROOT}/registry.json`);
}

export async function loadProblems284(): Promise<BenchmarkProblem[]> {
  return fetchJson<BenchmarkProblem[]>(`${DATA_ROOT}/problems_284.json`);
}

export async function loadFeaturedCases(): Promise<FeaturedCase[]> {
  return fetchJson<FeaturedCase[]>(`${DATA_ROOT}/featured_cases.json`);
}

export async function loadResearchMetrics(): Promise<any> {
  return fetchJson<any>(`${DATA_ROOT}/research_metrics.json`);
}

export async function loadOodCases(): Promise<any[]> {
  return fetchJson<any[]>(`${DATA_ROOT}/ood_120_cases.json`);
}

export async function loadFlipPairs(): Promise<any[]> {
  return fetchJson<any[]>(`${DATA_ROOT}/flip_pairs_40.json`);
}

export async function loadVersionPack(version: RegisteredVersion): Promise<VersionPack> {
  const cached = versionPackCache.get(version.id);
  if (cached) return cached;
  const pack = await fetchJson<VersionPack>(version.pack_url);
  versionPackCache.set(version.id, pack);
  return pack;
}

export async function loadProblemTrace(
  split: string,
  problemId: string,
  versionId: string
): Promise<ProblemTrace | null> {
  const custom = customTraceMap.get(versionId)?.[problemId];
  if (custom) return custom;

  let shard = shardCache.get(split);
  if (!shard) {
    try {
      shard = await fetchJson<Record<string, Record<string, ProblemTrace>>>(
        `${DATA_ROOT}/shards/${split}.json`
      );
      shardCache.set(split, shard);
    } catch {
      return null;
    }
  }
  return shard[problemId]?.[versionId] ?? null;
}

/**
 * 浏览器端热插拔导入新的实验包（支持标准 VersionPack JSON 或原始 *_details.jsonl）
 */
export function parseImportedVersionFile(
  rawText: string,
  meta: {
    id: string;
    name: string;
    short_name: string;
    track: 'text' | 'multimodal';
    eval_condition: string;
  },
  problemsMap: Map<string, BenchmarkProblem>
): { version: RegisteredVersion; pack: VersionPack } {
  const trimmed = rawText.trim();
  // Case 1: Standard VersionPack JSON
  if (trimmed.startsWith('{') && trimmed.endsWith('}') && !trimmed.includes('\n{')) {
    const parsed = JSON.parse(trimmed);
    if (parsed.records && parsed.summary) {
      const pack: VersionPack = {
        version_id: meta.id,
        summary: parsed.summary,
        records: parsed.records,
      };
      versionPackCache.set(meta.id, pack);
      const version: RegisteredVersion = {
        id: meta.id,
        track: meta.track,
        name: meta.name,
        short_name: meta.short_name,
        model_base: '本地导入模型包',
        paradigm: '自定义数据包热插拔导入',
        eval_condition: meta.eval_condition,
        hardware: '本地导入 JSON',
        status: 'custom_imported',
        is_default_active: false,
        pack_url: '',
        has_traces: false,
        summary: parsed.summary,
        is_custom_imported: true,
      };
      return { version, pack };
    }
  }

  // Case 2: JSONL *_details.jsonl
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const grouped = new Map<string, any[]>();
  for (const line of lines) {
    try {
      const row = JSON.parse(line);
      if (row.problem_id && problemsMap.has(row.problem_id)) {
        const arr = grouped.get(row.problem_id) || [];
        arr.push(row);
        grouped.set(row.problem_id, arr);
      }
    } catch {
      // skip malformed lines
    }
  }

  if (grouped.size === 0) {
    throw new Error('未识别到匹配 284 基准题号的有效记录，请检查 JSON / JSONL 格式。');
  }

  const records: Record<string, VersionRecord> = {};
  const traces: Record<string, ProblemTrace> = {};
  let n = 0,
    strictCnt = 0,
    mcCnt = 0,
    legalCnt = 0,
    seenN = 0,
    seenStrict = 0,
    unseenN = 0,
    unseenStrict = 0,
    unseenMc = 0,
    totAtt = 0,
    totTok = 0;
  const bySplit: Record<string, { n: number; strict: number; mc: number; legal: number }> = {};

  for (const [pid, cands] of grouped.entries()) {
    const prob = problemsMap.get(pid)!;
    // Zero-GT monotonic selector
    cands.sort((a, b) => {
      const va = a.verify || {};
      const vb = b.verify || {};
      const la = va.legal_ok ? 0 : 1;
      const lb = vb.legal_ok ? 0 : 1;
      if (la !== lb) return la - lb;
      const ca =
        va.legal_ok && (va.engine_total_cents != null || va.engine_total_yuan != null)
          ? Number(va.engine_total_cents ?? Math.round(Number(va.engine_total_yuan) * 100))
          : 1e15;
      const cb =
        vb.legal_ok && (vb.engine_total_cents != null || vb.engine_total_yuan != null)
          ? Number(vb.engine_total_cents ?? Math.round(Number(vb.engine_total_yuan) * 100))
          : 1e15;
      return ca - cb;
    });
    const row = cands[0];
    const v = row.verify || {};
    const strictOpt =
      typeof v.strict_opt === 'boolean' ? v.strict_opt : Boolean(v.is_optimal && v.math_consistent);
    const mcStrict =
      typeof v.model_consistent_strict_opt === 'boolean' ? v.model_consistent_strict_opt : strictOpt;
    const legalOk = Boolean(v.legal_ok);
    const engCents =
      v.engine_total_cents != null
        ? Number(v.engine_total_cents)
        : v.engine_total_yuan != null
          ? Math.round(Number(v.engine_total_yuan) * 100)
          : null;
    const gtOpt = prob.ground_truth.optimal_total_cents;
    const attempts = row.adaptive_bon?.attempts_used ?? cands.length;

    n++;
    if (strictOpt) strictCnt++;
    if (mcStrict) mcCnt++;
    if (legalOk) legalCnt++;
    totAtt += attempts;
    totTok += Number(row.total_assistant_tokens || 0);

    const sp = prob.split;
    bySplit[sp] = bySplit[sp] || { n: 0, strict: 0, mc: 0, legal: 0 };
    bySplit[sp].n++;
    if (strictOpt) bySplit[sp].strict++;
    if (mcStrict) bySplit[sp].mc++;
    if (legalOk) bySplit[sp].legal++;

    if (prob.is_unseen_rule) {
      unseenN++;
      if (strictOpt) unseenStrict++;
      if (mcStrict) unseenMc++;
    } else {
      seenN++;
      if (strictOpt) seenStrict++;
    }

    records[pid] = {
      strict_opt: strictOpt,
      mc_strict: mcStrict,
      legal_ok: legalOk,
      engine_total_cents: engCents,
      py_self_cents: v.py_self_total_yuan ? Math.round(Number(v.py_self_total_yuan) * 100) : null,
      py_matches_last_sim: typeof v.py_matches_last_sim === 'boolean' ? v.py_matches_last_sim : null,
      delta_cents: engCents != null && legalOk ? engCents - gtOpt : null,
      pred_checkouts: row.v25_repair?.repaired_checkouts || null,
      attempts_used: attempts,
      early_stopped: Boolean(row.adaptive_bon?.early_stopped ?? attempts === 1),
      assistant_tokens: Number(row.total_assistant_tokens || 0),
      python_calls: Number(row.python_calls_used || 0),
      promo_calls: Number(row.promo_calls_used || row.tool_calls_used || 0),
      any_tool_error: Boolean(row.any_tool_error),
      revised_after_tool: Boolean(row.revised_after_tool),
      perc_exact: typeof v.perc_exact_match === 'boolean' ? v.perc_exact_match : null,
      perc_weighted: typeof v.r_perc_weighted === 'number' ? v.r_perc_weighted : null,
      attribution_2x2: row.attribution_2x2 || null,
      error_code: v.error_code || null,
      v25_repair: null,
    };

    if (Array.isArray(row.turns)) {
      traces[pid] = {
        steps: row.turns.slice(0, 8).map((t: any, idx: number) => ({
          idx,
          role: t.role === 'tool' ? 'tool' : 'assistant',
          think: t.role !== 'tool' ? String(t.content || '').slice(0, 800) : undefined,
          output: t.role === 'tool' ? String(t.content || '').slice(0, 800) : undefined,
          is_error: t.role === 'tool' && String(t.content || '').includes('false'),
        })),
      };
    }
  }

  const summary: VersionSummary = {
    n,
    strict_opt: Number((strictCnt / n).toFixed(4)),
    strict_cnt: strictCnt,
    mc_strict: Number((mcCnt / n).toFixed(4)),
    mc_cnt: mcCnt,
    legal_rate: Number((legalCnt / n).toFixed(4)),
    seen_n: seenN,
    seen_strict_opt: seenN ? Number((seenStrict / seenN).toFixed(4)) : 0,
    seen_strict_cnt: seenStrict,
    unseen_n: unseenN,
    unseen_strict_opt: unseenN ? Number((unseenStrict / unseenN).toFixed(4)) : 0,
    unseen_strict_cnt: unseenStrict,
    unseen_mc_strict: unseenN ? Number((unseenMc / unseenN).toFixed(4)) : 0,
    mean_attempts: Number((totAtt / n).toFixed(2)),
    mean_tokens: Math.round(totTok / n),
    by_split: Object.fromEntries(
      Object.entries(bySplit).map(([sp, d]) => [
        sp,
        {
          n: d.n,
          strict_opt: Number((d.strict / d.n).toFixed(4)),
          strict_cnt: d.strict,
          mc_strict: Number((d.mc / d.n).toFixed(4)),
          mc_cnt: d.mc,
          legal_rate: Number((d.legal / d.n).toFixed(4)),
        },
      ])
    ),
  };

  const pack: VersionPack = { version_id: meta.id, summary, records };
  versionPackCache.set(meta.id, pack);
  customTraceMap.set(meta.id, traces);

  const version: RegisteredVersion = {
    id: meta.id,
    track: meta.track,
    name: meta.name,
    short_name: meta.short_name,
    model_base: '本地热插拔导入',
    paradigm: 'JSONL 实验明细实时解析',
    eval_condition: meta.eval_condition,
    hardware: '浏览器端实时解析导入',
    status: 'custom_imported',
    is_default_active: false,
    pack_url: '',
    has_traces: Object.keys(traces).length > 0,
    summary,
    is_custom_imported: true,
  };

  return { version, pack };
}
