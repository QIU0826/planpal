import { useState } from 'react';

const EXAMPLES = ['今天下午带5岁娃和老婆出去玩，不要太远', '周六和三个兄弟聚一下，搞点有意思的', '纪念日和女朋友约会，要有仪式感'];

const CAPSULES = [
  { label: '亲子放电', text: '带娃出去玩半天，要有儿童乐园和亲子餐厅' },
  { label: '纪念日约会', text: '纪念日约会，要有仪式感，环境要浪漫' },
  { label: '朋友聚聚', text: '和朋友聚一下，搞点竞技类的，别太贵' },
];

interface Props {
  onStartDemo: (scenario: 'family' | 'friends') => void;
  onStartCustom: (input: string) => void;
}

export default function InputPage({ onStartDemo, onStartCustom }: Props) {
  const [input, setInput] = useState('');
  const [placeholder] = useState(() => EXAMPLES[Math.floor(Math.random() * EXAMPLES.length)]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-16">
      <div className="w-full max-w-xl">
        <div className="text-center mb-10">
          <h1 className="text-5xl font-bold text-brand-600 tracking-tight mb-3">PlanPal</h1>
          <p className="text-gray-500 text-lg">告诉我你想怎么过周末，我帮你安排好一切</p>
        </div>

        <div className="relative mb-6">
          <textarea
            className="w-full p-5 rounded-2xl border border-gray-200 focus:border-brand-400 focus:ring-2 focus:ring-brand-50 outline-none resize-none text-lg leading-relaxed placeholder-gray-400 transition-all"
            rows={3}
            placeholder={placeholder}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && input.trim()) {
                e.preventDefault();
                onStartCustom(input.trim());
              }
            }}
          />
        </div>

        {input.trim() ? (
          <button
            className="w-full py-3.5 bg-brand-500 text-white rounded-full font-medium text-lg hover:bg-brand-600 transition-colors active:scale-[0.98]"
            onClick={() => onStartCustom(input.trim())}
          >
            开始规划
          </button>
        ) : (
          <>
            <div className="flex flex-wrap gap-2 justify-center mb-8">
              {CAPSULES.map((c) => (
                <button
                  key={c.label}
                  className="px-4 py-2 bg-white border border-gray-200 rounded-full text-sm text-gray-600 hover:border-brand-300 hover:text-brand-600 transition-colors"
                  onClick={() => setInput(c.text)}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="border-t border-gray-100 pt-8">
              <p className="text-center text-sm text-gray-400 mb-4">或者，快速体验 Demo 场景</p>
              <div className="grid grid-cols-2 gap-3">
                <button
                  className="py-4 px-4 bg-white border border-gray-200 rounded-2xl hover:border-brand-300 hover:shadow-sm transition-all text-left"
                  onClick={() => onStartDemo('family')}
                >
                  <div className="text-2xl mb-1">👨‍👩‍👧</div>
                  <div className="font-medium text-gray-800">家庭出游</div>
                  <div className="text-xs text-gray-400 mt-1">亲子·公园·餐厅</div>
                </button>
                <button
                  className="py-4 px-4 bg-white border border-gray-200 rounded-2xl hover:border-brand-300 hover:shadow-sm transition-all text-left"
                  onClick={() => onStartDemo('friends')}
                >
                  <div className="text-2xl mb-1">🍻</div>
                  <div className="font-medium text-gray-800">朋友聚会</div>
                  <div className="text-xs text-gray-400 mt-1">密室·精酿·下雨应急</div>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
