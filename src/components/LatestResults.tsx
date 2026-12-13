interface Summary {
  n: number;
  strict_cnt: number;
  mc_cnt: number;
  seen_n: number;
  seen_strict_cnt: number;
  unseen_n: number;
  unseen_strict_cnt: number;
}

export interface ResultsData {
  version_summaries: { mm_v25_r3: Summary; mm_v23_bon6: Summary };
  v25_frozen_audit: {
    iterations: { stage: string; buy_n_free_1: number; nth_fixed: number }[];
    zero_leakage: { routed_count: number; untouched_count: number };
  };
}

const percent = (count: number, total: number) => (100 * count / total).toFixed(2);

export function LatestResults({ metrics, onCompare }: { metrics: ResultsData; onCompare?: () => void }) {
  const { mm_v25_r3: latest, mm_v23_bon6: baseline } = metrics.version_summaries;
  const audit = metrics.v25_frozen_audit;
  const rules = audit.iterations.find(row => row.stage.startsWith('v2.5 R3'));
  const gain = latest.unseen_strict_cnt - baseline.unseen_strict_cnt;
  const scores = [
    { label: '总体最优方案通过率', count: latest.strict_cnt, total: latest.n },
    { label: '未见规则通过率', count: latest.unseen_strict_cnt, total: latest.unseen_n },
    { label: '已见规则通过率', count: latest.seen_strict_cnt, total: latest.seen_n },
    { label: '建模一致且方案最优', count: latest.mc_cnt, total: latest.n },
  ];

  return (
    <section className="card-elevated rounded-2xl p-5 sm:p-7 space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <span className="bg-slate-900 text-white px-3 py-1 rounded-lg text-sm font-semibold">v2.5 R3</span>
        <h2 className="font-semibold text-lg">多模态完整系统 · 最新评测</h2>
      </div>
      <dl className="grid grid-cols-2 lg:grid-cols-4 gap-y-5 gap-x-3 tabular-nums">
        {scores.map(({ label, count, total }, index) => (
          <div key={label}>
            <dt className="text-[13px] sm:text-sm text-slate-600">{label}</dt>
            <dd className="flex items-baseline flex-wrap gap-x-2 mt-1">
              <strong className={`text-2xl sm:text-3xl tracking-tight ${index < 2 ? 'text-[#c73c1b]' : 'text-slate-900'}`}>{percent(count, total)}%</strong>
              <span className="text-xs text-slate-500">{count}/{total}</span>
            </dd>
          </div>
        ))}
      </dl>
      <div className="bg-[#fff5ef] rounded-xl p-4 text-sm leading-6 text-slate-800">
        <h3 className="font-semibold">未见规则比 v2.3 BoN@6 多答对 {gain} 题，提升 {percent(gain, latest.unseen_n)} 个百分点</h3>
        {rules && <div className="mt-2 flex flex-wrap gap-x-8 gap-y-1 tabular-nums">
          <span>买赠　<b>{rules.buy_n_free_1.toFixed(2)}%</b>　64/67</span>
          <span>指定件特价　<b>{rules.nth_fixed.toFixed(2)}%</b>　19/20</span>
        </div>}
      </div>
      <p className="text-sm leading-6 text-slate-600">
        固定 {latest.n} 题，按最终方案是否合规且达到最低实付计分。系统沿用 {audit.zero_leakage.untouched_count} 题的多次采样结果，对另外 {audit.zero_leakage.routed_count} 题重读截图局部、生成优惠计算代码，再用工具验证并择优。
      </p>
      {onCompare && (
        <div className="border-t border-slate-200 pt-5 space-y-3 text-sm leading-6">
          <h3 className="font-semibold">逐题核对结果</h3>
          <p>与 v2.3 BoN@6 相比，买赠多答对 33 题，指定件特价多答对 5 题，已见规则多答对 1 题。原先答对的题全部保持正确。</p>
          <p>剩余 9 道错题中，6 道读错商品或优惠券，2 道过早停止计算，1 道在商品密集的大购物车上出错。</p>
          <button className="cursor-pointer text-orange-800 font-medium hover:underline" onClick={onCompare}>查看各版本逐题对比 →</button>
        </div>
      )}
    </section>
  );
}
