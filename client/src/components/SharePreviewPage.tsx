import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { PlanResult, ExecutedStep } from '../types';

function getWeatherEmoji(condition?: string): string {
  switch (condition) {
    case 'sunny': return '☀️';
    case 'cloudy': return '⛅';
    case 'rainy': return '🌧️';
    default: return '🌤️';
  }
}

const activityIcons: Record<string, string> = {
  '户外活动': '🏞️',
  '室内活动': '🏛️',
  '室内竞技': '🏃',
  '餐饮': '🍜',
  '休闲娱乐': '🎨',
};

interface ShareData {
  plan: PlanResult | null;
  execution: { executed_steps: ExecutedStep[]; summary: any; share_text?: string } | null;
}

export default function SharePreviewPage() {
  const [data, setData] = useState<ShareData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = window.location.pathname.split('/share/')[1];
    if (!token) {
      setError('无效的分享链接');
      setLoading(false);
      return;
    }

    fetch(`/api/share/${encodeURIComponent(token)}`)
      .then((res) => {
        if (!res.ok) throw new Error('分享链接已过期或不存在');
        return res.json();
      })
      .then((json) => {
        setData(json);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message);
        setLoading(false);
      });
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-brand-50 to-white">
        <motion.div
          animate={{ opacity: [0.4, 1, 0.4] }}
          transition={{ repeat: Infinity, duration: 1.5 }}
          className="text-brand-500 text-lg font-medium"
        >
          加载分享内容…
        </motion.div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 bg-gradient-to-b from-brand-50 to-white">
        <div className="text-5xl mb-4">🔗</div>
        <p className="text-gray-700 text-lg font-medium mb-2">链接已失效</p>
        <p className="text-gray-400 text-sm">{error || '无法加载分享内容'}</p>
        <p className="text-gray-400 text-xs mt-4">此链接由 PlanPal 生成，可能已被作者删除</p>
      </div>
    );
  }

  const { plan, execution } = data;
  const variant = plan?.alternatives?.[plan.recommended_index || 0];
  const phases = execution?.executed_steps || [];
  const summary = execution?.summary;

  return (
    <div className="min-h-screen flex flex-col items-center px-4 py-8 bg-gradient-to-b from-brand-50/30 to-white">
      <div className="w-full max-w-lg">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center mb-6"
        >
          <div className="text-3xl mb-2">📋</div>
          <h1 className="text-xl font-bold text-gray-800">{plan?.title || '周末行程'}</h1>
          {plan?.weather && (
            <div className="flex items-center justify-center gap-2 mt-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
                {getWeatherEmoji(plan.weather.condition)} {plan.weather.temperature?.min}°C~{plan.weather.temperature?.max}°C
              </span>
              <span className="text-xs text-gray-400">{plan.weather.summary}</span>
            </div>
          )}
        </motion.div>

        {/* Plan timeline — read-only */}
        {variant && variant.phases.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden mb-4"
          >
            <div className="px-5 py-3 bg-brand-50 border-b border-brand-100">
              <span className="font-semibold text-brand-700 text-sm">{variant.label}</span>
            </div>
            <div className="divide-y divide-gray-50">
              {variant.phases.map((phase, i) => (
                <div key={i} className="px-5 py-4 flex gap-3">
                  <div className="text-2xl shrink-0 mt-0.5">
                    {activityIcons[phase.activity_type] || '📍'}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs text-brand-500 font-medium bg-brand-50 px-2 py-0.5 rounded-full">
                        {phase.time_slot}
                      </span>
                    </div>
                    <p className="font-medium text-gray-800 text-sm">
                      {phase.meituan_url ? (
                        <a
                          href={phase.meituan_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-brand-600 hover:text-brand-700 underline decoration-dotted underline-offset-2"
                        >
                          {phase.poi_name}
                        </a>
                      ) : (
                        phase.poi_name
                      )}
                    </p>
                    <p className="text-xs text-gray-400 mt-0.5">{phase.why_selected}</p>
                  </div>
                </div>
              ))}
            </div>
            {variant.total_cost && (
              <div className="px-5 py-3 bg-gray-50 border-t border-gray-100">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">预估总费用</span>
                  <span className="font-semibold text-gray-800">¥{variant.total_cost.total}</span>
                </div>
              </div>
            )}
          </motion.div>
        )}

        {/* Execution status (if executed) */}
        {phases.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden mb-6"
          >
            <div className="px-5 py-3 bg-teal-50 border-b border-teal-100">
              <span className="font-medium text-teal-700 text-sm">预订状态</span>
              {summary && <span className="text-xs text-teal-500 ml-2">¥{summary.total_cost}</span>}
            </div>
            <div className="divide-y divide-gray-50">
              {phases.map((step, i) => (
                <div key={i} className="px-5 py-3 flex items-center gap-3">
                  <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-xs ${
                    step.success ? 'bg-teal-100 text-teal-600' : 'bg-amber-100 text-amber-600'
                  }`}>
                    {step.success ? '✓' : '!'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-gray-700">
                      {step.poi_name}
                      {step.replaced_to && <span className="text-brand-500 ml-1">→ {step.replaced_to}</span>}
                    </p>
                    <p className="text-xs text-gray-400 truncate">{step.details}</p>
                  </div>
                  {step.reservation_id && (
                    <span className="text-xs text-gray-400 shrink-0">{step.reservation_id}</span>
                  )}
                </div>
              ))}
            </div>
          </motion.div>
        )}

        {/* Footer branding */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.4 }}
          className="text-center"
        >
          <p className="text-sm text-gray-400">
            — 由 <span className="text-brand-500 font-medium">PlanPal</span> 智能规划 —
          </p>
          <p className="text-xs text-gray-300 mt-1">周末闲时活动规划助手</p>
        </motion.div>
      </div>
    </div>
  );
}
