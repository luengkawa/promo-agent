import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import type {
  BenchmarkProblem,
  FeaturedCase,
  RegisteredVersion,
  RegistryConfig,
  VersionPack,
} from './types/promo';
import {
  loadFeaturedCases,
  loadFlipPairs,
  loadOodCases,
  loadProblems284,
  loadRegistry,
  loadResearchMetrics,
  loadVersionPack,
} from './services/dataPackService';
import { loadLiveConfig, type LiveInferenceConfig } from './services/liveInferenceAdapter';
import { Header } from './components/Header';
import { ModelRegistryDrawer } from './components/ModelRegistryDrawer';
import { LiveInferenceDrawer } from './components/LiveInferenceDrawer';
import { ExperienceMode } from './components/ux/ExperienceMode';
const ResearchMode = lazy(() =>
  import('./components/research/ResearchMode').then((m) => ({ default: m.ResearchMode }))
);

export function App() {
  const [mode, setMode] = useState<'ux' | 'research'>('ux');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [registry, setRegistry] = useState<RegistryConfig | null>(null);
  const [versions, setVersions] = useState<RegisteredVersion[]>([]);
  const [activeTextId, setActiveTextId] = useState<string>('text_9b_abon4');
  const [activeMmId, setActiveMmId] = useState<string>('mm_v25_r3');
  const [problems, setProblems] = useState<BenchmarkProblem[]>([]);
  const [featuredCases, setFeaturedCases] = useState<FeaturedCase[]>([]);
  const [metrics, setMetrics] = useState<any>(null);
  const [oodCases, setOodCases] = useState<any[]>([]);
  const [flipPairs, setFlipPairs] = useState<any[]>([]);
  const [versionPacks, setVersionPacks] = useState<Record<string, VersionPack>>({});

  const [registryOpen, setRegistryOpen] = useState(false);
  const [liveOpen, setLiveOpen] = useState(false);
  const [liveConfig, setLiveConfig] = useState<LiveInferenceConfig>(() => loadLiveConfig());
  const [jumpProblemId, setJumpProblemId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      loadRegistry(),
      loadProblems284(),
      loadFeaturedCases(),
      loadResearchMetrics(),
      loadOodCases(),
      loadFlipPairs(),
    ])
      .then(([reg, probs, feat, resMetrics, ood, flips]) => {
        if (cancelled) return;
        setRegistry(reg);
        setVersions(reg.versions);
        setActiveTextId(reg.active_versions.text);
        setActiveMmId(reg.active_versions.multimodal);
        setProblems(probs);
        setFeaturedCases(feat);
        setMetrics(resMetrics);
        setOodCases(ood);
        setFlipPairs(flips);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : '初始化数据包失败');
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const versionMap = useMemo(() => new Map(versions.map((v) => [v.id, v])), [versions]);
  const problemsMap = useMemo(() => new Map(problems.map((p) => [p.problem_id, p])), [problems]);

  const ensureVersionLoaded = useCallback(
    async (versionId: string) => {
      if (versionPacks[versionId]) return;
      const ver = versionMap.get(versionId);
      if (!ver || !ver.pack_url) return;
      try {
        const pack = await loadVersionPack(ver);
        setVersionPacks((prev) => (prev[versionId] ? prev : { ...prev, [versionId]: pack }));
      } catch {
        // ignore fetch errors for optional packs
      }
    },
    [versionMap, versionPacks]
  );

  // Preload active text & multimodal packs after boot
  useEffect(() => {
    if (!loading && versions.length > 0) {
      ensureVersionLoaded(activeMmId);
      ensureVersionLoaded(activeTextId);
    }
  }, [loading, versions.length, activeMmId, activeTextId, ensureVersionLoaded]);

  const activeTextVersion = versionMap.get(activeTextId);
  const activeMmVersion = versionMap.get(activeMmId);

  const handleSelectActive = (track: 'text' | 'multimodal', versionId: string) => {
    if (track === 'text') setActiveTextId(versionId);
    else setActiveMmId(versionId);
    ensureVersionLoaded(versionId);
  };

  const handleImportVersion = (version: RegisteredVersion, pack: VersionPack, setActive: boolean) => {
    setVersions((prev) => [version, ...prev]);
    setVersionPacks((prev) => ({ ...prev, [version.id]: pack }));
    if (setActive) {
      if (version.track === 'text') setActiveTextId(version.id);
      else setActiveMmId(version.id);
    }
  };

  const handleOpenInUxMode = (problemId: string) => {
    setJumpProblemId(problemId);
    setMode('ux');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8F8F6] flex flex-col items-center justify-center p-6 gap-3">
        <div className="w-10 h-10 rounded-xl bg-slate-900 flex items-center justify-center animate-pulse">
          <div className="w-4 h-4 rounded-full bg-[#FF5A36]" />
        </div>
        <div className="text-sm font-medium text-slate-800">正在载入 Promo-Agent 解耦数据包与精确引擎...</div>
        <div className="text-xs text-slate-400">纯文本 RLVR 基线 · 多模态 v2.5 · 零浮点 CPU 求解器</div>
      </div>
    );
  }

  if (error || !registry || !metrics) {
    return (
      <div className="min-h-screen bg-[#F8F8F6] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-red-200 p-6 space-y-2">
          <h1 className="text-base font-semibold text-red-700">数据包初始化失败</h1>
          <p className="text-xs text-slate-600">{error || '未找到 public/data-packs/registry.json'}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F8F6] text-slate-900 flex flex-col">
      <Header
        mode={mode}
        onModeChange={setMode}
        activeTextVersion={activeTextVersion}
        activeMmVersion={activeMmVersion}
        liveConfig={liveConfig}
        onOpenRegistry={() => setRegistryOpen(true)}
        onOpenLiveConfig={() => setLiveOpen(true)}
      />

      <main className="flex-1">
        {mode === 'ux' ? (
          <ExperienceMode
            problems={problems}
            featuredCases={featuredCases}
            activeTextVersion={activeTextVersion}
            activeMmVersion={activeMmVersion}
            versionPacks={versionPacks}
            ensureVersionLoaded={ensureVersionLoaded}
            liveConfig={liveConfig}
            onOpenResearch={() => {
              setMode('research');
              window.scrollTo({ top: 0 });
            }}
            externalJumpProblemId={jumpProblemId}
            onConsumeExternalJump={() => setJumpProblemId(null)}
          />
        ) : (
          <Suspense
            fallback={
              <div className="max-w-[1440px] mx-auto px-6 py-16 text-center text-xs text-slate-500">
                正在载入算法研究可视化看板与图表组件...
              </div>
            }
          >
            <ResearchMode
              metrics={metrics}
              problems={problems}
              versions={versions}
              versionPacks={versionPacks}
              ensureVersionLoaded={ensureVersionLoaded}
              oodCases={oodCases}
              flipPairs={flipPairs}
              onOpenInUxMode={handleOpenInUxMode}
            />
          </Suspense>
        )}
      </main>

      <footer className="mt-10 border-t border-slate-900/[0.07] bg-white/60">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-[11px] text-slate-500">
          <div className="space-y-0.5">
            <div className="font-medium text-slate-700">
              Promo-Agent 智能购物决策系统 · 融合 Promo-RLVR（纯文本 94.0% 基线）与 MM-Promo-Agent v2.5（多模态完整系统 96.83%）
            </div>
            <div>
              严格区分「真实历史回放」「CPU 实时精算（284/284 逐分零误差对齐）」与「模型实时推理（预留接口）」 · 数据包与前端完全解耦
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0 font-mono">
            <span>Schema v{registry.schema_version}</span>
            <span>·</span>
            <span>Zero-GPU Static + CPU Exact Engine</span>
          </div>
        </div>
      </footer>

      <ModelRegistryDrawer
        open={registryOpen}
        onClose={() => setRegistryOpen(false)}
        registry={registry}
        versions={versions}
        activeTextId={activeTextId}
        activeMmId={activeMmId}
        onSelectActive={handleSelectActive}
        problemsMap={problemsMap}
        onImportVersion={handleImportVersion}
      />

      <LiveInferenceDrawer
        open={liveOpen}
        onClose={() => setLiveOpen(false)}
        config={liveConfig}
        onChange={setLiveConfig}
      />
    </div>
  );
}

export default App;
