import { useMemo, useState } from 'react';
import { ArrowRight, ShoppingBag, Tags, Ticket, ScanText, Calculator } from 'lucide-react';
import { solveExactV2 } from '../engine/exactSolver';
import type { ProblemV2 } from '../types/promo';

interface Props {
  problem: ProblemV2;
  onDemo: () => void;
  onResearch: () => void;
}

const yuan = (cents: number) => (cents / 100).toLocaleString('zh-CN');
const tabs = ['为什么省钱', '怎么下单', 'AI 做了什么'];

export function Introduction({ problem, onDemo, onResearch }: Props) {
  const [tab, setTab] = useState(tabs[0]);
  const result = useMemo(() => solveExactV2(problem), [problem]);
  const orders = result.optimal_eval.checkouts;
  const extraCross = orders.reduce((sum, order) => sum + order.cross_discount_cents, 0)
    - result.single_eval.checkouts[0].cross_discount_cents;
  const explanations = tab === tabs[0] ? [
    { icon: Ticket, title: '多用一张店铺券', detail: '70 元券和 47 元券不能在同一单使用。分开结算，两张券都能用。', saving: result.split_saving_cents - extraCross },
    { icon: Tags, title: '多享两次跨店满减', detail: '满 200 减 30，每单限一次。三单都达标，满减从 30 元变成 90 元。', saving: extraCross },
  ] : [
    { icon: ScanText, title: '模型重新读了截图里的小字', detail: '这家店的“买二免一”优先免掉价格最低的商品。模型把规则写成代码，用 6 组价格检查计算结果。', saving: 0 },
    { icon: Calculator, title: '计算引擎比较不同的分单方式', detail: '逐单计算用券、满减和运费，再核对商品是否买齐、优惠是否冲突，找出实付最低的组合。', saving: 0 },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8">
      <section className="grid lg:grid-cols-[0.95fr_1.05fr] items-center gap-6 lg:gap-12 py-7 sm:py-12 lg:py-20">
        <div>
          <p className="flex gap-2 items-center text-sm text-slate-600">
            <ShoppingBag size={17}/> 购物车截图回放 · {problem.items.length} 种商品 · {problem.stores.length} 家店
          </p>
          <h1 className="mt-4 text-[clamp(1.85rem,4vw,3.3rem)] font-bold tracking-tight leading-[1.22]">
            同一车商品，<br/>拆成 {orders.length} 单<span className="text-[#cf421f]">多省 {yuan(result.split_saving_cents)} 元</span>
          </h1>
          <p className="mt-4 text-slate-600 text-[15px] leading-7 max-w-md">
            AI 从购物车截图里读出优惠规则，计算引擎帮你比较一起买和分开买，算清每单放哪些商品、用哪张券。
          </p>
          <div className="flex items-center gap-5 mt-6 flex-wrap">
            <button onClick={onDemo} className="cursor-pointer rounded-xl px-4 py-3 bg-slate-900 hover:bg-slate-700 text-white text-sm flex items-center gap-2">
              查看原图和账单 <ArrowRight size={16}/>
            </button>
            <button onClick={onResearch} className="text-sm text-slate-700 cursor-pointer hover:underline underline-offset-4">查看训练与评测</button>
          </div>
        </div>
        <div className="card-elevated rounded-2xl p-4 sm:p-7">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center text-center text-xs sm:text-sm text-slate-600 py-5 bg-[#fff5ef] rounded-xl tabular-nums">
            <div>一起买，已用券<strong className="block text-2xl sm:text-4xl text-slate-900 mt-2">¥{yuan(result.single_checkout_total_cents)}</strong></div>
            <ArrowRight size={20}/>
            <div>分 {orders.length} 单买，含运费<strong className="block text-2xl sm:text-4xl text-[#c73c1b] mt-2">¥{yuan(result.optimal_total_cents)}</strong></div>
          </div>
          <div className="flex justify-between sm:justify-start sm:gap-6 mt-3 border-b border-slate-200">
            {tabs.map(label => (
              <button key={label} onClick={() => setTab(label)} aria-pressed={tab === label}
                className={`cursor-pointer text-[13px] sm:text-sm font-medium py-3 border-b-2 ${tab === label ? 'border-[#e54d2e]' : 'border-transparent text-slate-500 hover:text-slate-900'}`}>
                {label}
              </button>
            ))}
          </div>
          <div aria-live="polite" className="divide-y divide-dashed divide-slate-200 sm:min-h-52">
            {tab === tabs[1] ? orders.map((order, index) => (
              <div key={index} className="py-3 text-sm">
                <div className="flex justify-between font-semibold">第 {index + 1} 单<span>¥{yuan(order.total_cents)}</span></div>
                <p className="text-slate-600 text-xs mt-1 leading-5">{problem.items.filter(item => order.items.includes(item.id)).map(item => item.name + ' × ' + item.qty).join('、')}</p>
                <p className="text-xs text-orange-800 mt-1">店铺券减 {yuan(order.stores.reduce((sum, store) => sum + store.coupon_discount_cents, 0))} 元，跨店再减 {yuan(order.cross_discount_cents)} 元</p>
              </div>
            )) : explanations.map(({ icon: Icon, title, detail, saving }) => (
              <div key={title} className="flex items-start gap-3 pt-5 pb-4 last:pb-1">
                <Icon size={18} className="mt-0.5 shrink-0 text-slate-500 hidden sm:block"/>
                <div className="flex-1">
                  <h2 className="font-semibold text-sm sm:text-base flex justify-between gap-1">{title}
                    {saving > 0 && <span className="text-[#c73c1b]">省 {yuan(saving)} 元</span>}
                  </h2>
                  <p className="text-[13px] sm:text-sm leading-6 mt-1 text-slate-600">{detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
      <section className="border-t border-slate-200 py-7">
        <h2 className="font-semibold text-lg">换一辆购物车，AI 还能算对吗？</h2>
        <p className="text-sm leading-6 text-slate-600 mt-2">多模态系统 v2.5 在 284 道题中答对 275 道。其中 233 道沿用上一版结果，51 道重新识别局部截图并计算。</p>
        <div className="flex gap-x-14 gap-y-4 flex-wrap my-5">
          {[[275, 284, '全部题目'], [192, 197, '训练中见过的规则'], [83, 87, '训练中未见的规则']].map(([count, total, label]) => (
            <div key={label} className="text-sm text-slate-600">
              {label}
              <div className="mt-1"><strong className="text-2xl text-slate-900">{(+count / +total * 100).toFixed(2)}%</strong>　{count}/{total}</div>
            </div>
          ))}
        </div>
        <button onClick={onResearch} className="cursor-pointer text-sm text-orange-800 hover:underline">查看模型训练过程和评测方法 →</button>
      </section>
    </div>
  );
}
