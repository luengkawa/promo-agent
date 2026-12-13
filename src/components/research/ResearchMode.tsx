import { LatestResults } from '../LatestResults';
import React, { useState } from 'react';
import {
  Activity,
  Columns,
  Eye,
  GitCompare,
  LayoutDashboard,
  Sparkles,
} from 'lucide-react';
import type { BenchmarkProblem, RegisteredVersion, VersionPack } from '../../types/promo';
import { OverviewTab } from './OverviewTab';
import { TrainingTab } from './TrainingTab';
import { AblationTab } from './AblationTab';
import { VisualAttributionTab } from './VisualAttributionTab';
import { ScalingUnseenTab } from './ScalingUnseenTab';
import { CrossVersionArena } from './CrossVersionArena';

interface ResearchModeProps {
  metrics: any;
  problems: BenchmarkProblem[];
  versions: RegisteredVersion[];
  versionPacks: Record<string, VersionPack>;
  ensureVersionLoaded: (versionId: string) => Promise<void>;
  oodCases: any[];
  flipPairs: any[];
  onOpenInUxMode: (problemId: string) => void;
}

const TABS = [
  { id: 'overview', label: '版本演进', icon: LayoutDashboard },
  { id: 'training', label: 'SFT/GRPO 与奖励设计', icon: Activity },
  { id: 'ablation', label: '核心消融实验', icon: GitCompare },
  { id: 'visual', label: '视觉与干扰测试', icon: Eye },
  { id: 'scaling', label: '未见规则与推理扩展', icon: Sparkles },
  { id: 'arena', label: '同题多版本对比', icon: Columns },
] as const;

type TabId = (typeof TABS)[number]['id'];

export const ResearchMode: React.FC<ResearchModeProps> = ({
  metrics,
  problems,
  versions,
  versionPacks,
  ensureVersionLoaded,
  oodCases,
  flipPairs,
  onOpenInUxMode,
}) => {
  const [compare, setCompare] = useState(false);
  const [tab, setTab] = useState<TabId>('overview');

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5">
      <nav aria-label="评测视图" className="flex gap-6 border-b border-slate-200">
        {['最新成绩 · v2.5 R3', '实验对比'].map((label, index) => (
          <button key={label} aria-pressed={compare === Boolean(index)}
            className="cursor-pointer pb-3 text-sm font-semibold border-b-2 border-transparent text-slate-500 aria-pressed:text-slate-950 aria-pressed:border-[#e54d2e]"
            onClick={() => setCompare(Boolean(index))}>{label}</button>
        ))}
      </nav>
      {!compare ? (
        <LatestResults metrics={metrics} onCompare={() => {
          setTab('arena');
          setCompare(true);
          window.scrollTo({ top: 0 });
        }} />
      ) : (
        <>
          <p className="text-sm text-slate-600">实验对比包含早期模型、训练过程和专项测试。各实验使用的题集与推理次数见对应说明。</p>
          <div className="flex flex-wrap items-center gap-1.5 pb-1">
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-all cursor-pointer border ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                      : 'bg-white text-slate-600 border-slate-200/80 hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#FF5A36]' : 'text-slate-400'}`} />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* Tab Content */}
          {tab === 'overview' && <OverviewTab metrics={metrics} onGoArena={() => setTab('arena')} />}
          {tab === 'training' && <TrainingTab metrics={metrics} />}
          {tab === 'ablation' && <AblationTab metrics={metrics} />}
          {tab === 'visual' && (
            <VisualAttributionTab metrics={metrics} oodCases={oodCases} flipPairs={flipPairs} />
          )}
          {tab === 'scaling' && <ScalingUnseenTab metrics={metrics} />}
          {tab === 'arena' && (
            <CrossVersionArena
              problems={problems}
              versions={versions}
              versionPacks={versionPacks}
              ensureVersionLoaded={ensureVersionLoaded}
              rescuedIds={metrics.v25_frozen_audit?.rescued_ids || []}
              onOpenInUxMode={onOpenInUxMode}
            />
          )}
        </>
      )}
    </div>
  );
};
