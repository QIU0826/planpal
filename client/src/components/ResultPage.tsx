import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { PlanResult } from '../types';

interface Props {
  plan: PlanResult;
  selectedVariantId: string | null;
  partySize?: number;
  onSelectVariant: (id: string) => void;
  onConfirm: (variantId?: string) => void;
  onAdjust: (adjustment: string) => void;
  onSaveLater?: () => void;
}

const activityIcons: Record<string, string> = {
  '户外活动': '🏞️',
  '室内活动': '🏛️',
  '室内竞技': '🏃',
  '餐饮': '🍜',
  '休闲娱乐': '🎨',
};

const variantBadges: Record<string, { emoji: string; desc: string }> = {
  '最佳推荐': { emoji: '⭐', desc: '综合最优' },
  '更实惠': { emoji: '💰', desc: '省钱之选' },
  '更网红': { emoji: '🔥', desc: '出片首选' },
};

// Generate a weather tip for a phase based on weather and activity type
function getPhaseWeatherTip(
  weather: PlanResult['weather'],
  activityType: string,
  timeSlot: string
): string | null {
  if (!weather) return null;

  const isOutdoor = activityType === '户外活动';
  const isEvening = timeSlot.includes('17:') || timeSlot.includes('18:') || timeSlot.includes('19:');
  const tempMax = weather.temperature?.max || 25;
  const tempMin = weather.temperature?.min || 18;
  const isHot = tempMax >= 30;
  const isCool = tempMin <= 18;

  if (!weather.outdoor_suitable) {
    if (isOutdoor) return null; // Won't happen — planner already switched
    return '室内活动不受天气影响，安心享受 🔒';
  }

  if (isOutdoor && weather.condition === 'sunny') {
    if (isHot) return '天气较热，记得涂防晒带上水壶 🧴';
    if (isEvening) return `${isCool ? `傍晚温度约${tempMin}°C，` : ''}带件薄外套以防降温 🧥`;
    return '下午阳光正好，拍照超出片 📸';
  }

  if (isOutdoor && weather.condition === 'cloudy') {
    return '多云天气不晒，户外活动正合适 ⛅';
  }

  if (activityType === '餐饮') {
    if (isHot) return '天热建议选个有空调的位置 🍃';
    if (weather.condition === 'rainy') return '雨天来碗热汤暖身 🍲';
    return null;
  }

  if (activityType === '休闲娱乐' && !isOutdoor) {
    if (weather.condition === 'rainy') return '外面下雨，室内活动刚刚好 ☔';
    return null;
  }

  return null;
}

function getWeatherEmoji(condition?: string): string {
  switch (condition) {
    case 'sunny': return '☀️';
    case 'cloudy': return '⛅';
    case 'rainy': return '🌧️';
    default: return '🌤️';
  }
}

export default function ResultPage({ plan, selectedVariantId, partySize = 2, onSelectVariant, onConfirm, onAdjust, onSaveLater }: Props) {
  const variant = plan.alternatives.find((a) => a.id === selectedVariantId) || plan.alternatives[0];
  const [adjustText, setAdjustText] = useState('');
  const [adjusting, setAdjusting] = useState(false);
  const [showSaveTip, setShowSaveTip] = useState(false);

  const handleAdjust = () => {
    if (!adjustText.trim()) return;
    setAdjusting(true);
    onAdjust(adjustText.trim());
    setAdjustText('');
    // The parent will call setPlan when the new plan arrives, which will reset adjusting
    setTimeout(() => setAdjusting(false), 5000); // safety timeout
  };

  const handleSaveLater = () => {
    setShowSaveTip(true);
    onSaveLater?.();
    setTimeout(() => setShowSaveTip(false), 2500);
  };

  return (
    <div className="min-h-screen flex flex-col items-center px-4 py-6">
      <div className="w-full max-w-xl">
        {/* Header */}
        <motion.div initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} className="text-center mb-4">
          <h2 className="text-xl font-bold text-gray-800">{plan.title}</h2>
          {plan.weather && (
            <div className="flex items-center justify-center gap-2 mt-2 flex-wrap">
              <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium ${
                plan.weather.outdoor_suitable
                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                  : 'bg-blue-50 text-blue-700 border border-blue-200'
              }`}>
                {getWeatherEmoji(plan.weather.condition)} {plan.weather.temperature?.min}°C~{plan.weather.temperature?.max}°C
              </span>
              <span className="text-xs text-gray-400">{plan.weather.summary}</span>
              {!plan.weather.outdoor_suitable && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-100 text-blue-700 rounded-full text-xs font-medium">
                  🏠 全程室内方案
                </span>
              )}
            </div>
          )}
        </motion.div>

        {/* Variant picker — horizontal scroll cards */}
        {plan.alternatives.length > 1 && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="mb-4"
          >
            <p className="text-xs text-gray-400 mb-2 px-1">选择你喜欢的方案</p>
            <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide">
              {plan.alternatives.map((alt) => {
                const isSelected = selectedVariantId === alt.id;
                const badge = variantBadges[alt.label] || { emoji: '📍', desc: '' };
                return (
                  <button
                    key={alt.id}
                    onClick={() => onSelectVariant(alt.id)}
                    className={`shrink-0 px-4 py-3 rounded-xl text-left transition-all duration-200 min-w-[120px] ${
                      isSelected
                        ? 'bg-brand-500 text-white shadow-md shadow-brand-200 scale-105'
                        : 'bg-white border border-gray-200 text-gray-700 hover:border-brand-300 hover:shadow-sm'
                    }`}
                  >
                    <div className="text-lg mb-0.5">{badge.emoji}</div>
                    <div className={`text-sm font-semibold ${isSelected ? 'text-white' : 'text-gray-800'}`}>
                      {alt.label}
                    </div>
                    <div className={`text-xs mt-0.5 ${isSelected ? 'text-white/80' : 'text-gray-400'}`}>
                      ¥{alt.total_cost.total}
                    </div>
                    <div className={`text-xs ${isSelected ? 'text-white/70' : 'text-gray-400'}`}>
                      {badge.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}

        {/* Main plan card */}
        <motion.div
          key={selectedVariantId}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden mb-4"
        >
          {/* Card header */}
          <div className="bg-brand-50 px-5 py-3 border-b border-brand-100 flex items-center justify-between">
            <span className="font-semibold text-brand-700 text-sm">{variant.label}</span>
            <div className="flex items-center gap-3 text-xs text-brand-500">
              <span>⏱️ {Math.floor(variant.total_duration_minutes / 60)}h{variant.total_duration_minutes % 60}m</span>
              <span>🚗 {variant.total_travel_minutes}min</span>
            </div>
          </div>

          {/* Phases */}
          <div className="divide-y divide-gray-50">
            {variant.phases.map((phase, i) => (
              <motion.div
                key={`${phase.poi_id}-${i}`}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.2 + i * 0.08 }}
                className="px-5 py-4 flex gap-3"
              >
                <div className="text-2xl shrink-0 mt-0.5">
                  {activityIcons[phase.activity_type] || '📍'}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className="text-xs text-brand-500 font-medium bg-brand-50 px-2 py-0.5 rounded-full">
                      {phase.time_slot}
                    </span>
                    {phase.travel_from_previous > 0 && (
                      <span className="text-xs text-gray-400">🚗 {phase.travel_from_previous}min</span>
                    )}
                    {phase.reservation_needed && (
                      <span className="text-xs bg-teal-50 text-teal-600 px-2 py-0.5 rounded-full">可预订</span>
                    )}
                  </div>
                  <p className="font-medium text-gray-800 text-sm">
                    {phase.meituan_url ? (
                      <a
                        href={phase.meituan_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-brand-600 hover:text-brand-700 underline decoration-dotted underline-offset-2 transition-colors"
                        title={`在美团查看 ${phase.poi_name} 详情`}
                      >
                        {phase.poi_name}
                        <span className="text-xs ml-1 text-brand-400">🔗</span>
                      </a>
                    ) : (
                      phase.poi_name
                    )}
                  </p>
                  <p className="text-xs text-gray-400 mt-0.5 leading-relaxed">{phase.why_selected}</p>
                  {(phase as any).price_per_person > 0 && (
                    <p className="text-xs text-gray-400 mt-1">
                      人均 ¥{(phase as any).price_per_person}
                    </p>
                  )}
                  {plan.weather && getPhaseWeatherTip(plan.weather, phase.activity_type, phase.time_slot) && (
                    <p className="text-xs text-brand-500 mt-1.5 bg-brand-50 inline-block px-2 py-0.5 rounded-full">
                      💡 {getPhaseWeatherTip(plan.weather, phase.activity_type, phase.time_slot)}
                    </p>
                  )}
                </div>
              </motion.div>
            ))}
          </div>

          {/* Cost summary */}
          <div className="px-5 py-3 bg-gray-50 border-t border-gray-100 space-y-1">
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">预估总费用</span>
              <span className="font-semibold text-gray-800">¥{variant.total_cost.total}</span>
            </div>
            <div className="flex justify-between text-xs text-gray-400">
              <span>
                门票 ¥{variant.total_cost.tickets} + 餐饮 ¥{variant.total_cost.dining}
                {(variant.total_cost as any).delivery > 0 ? ` + 配送 ¥${(variant.total_cost as any).delivery}` : ''}
              </span>
              <span className="text-brand-500 font-medium">人均 ¥{Math.round(variant.total_cost.total / partySize)}</span>
            </div>
          </div>

          {/* Risk flags */}
          {variant.risk_flags.length > 0 && (
            <div className="px-5 py-2 bg-amber-50 border-t border-amber-100 space-y-1">
              {variant.risk_flags.map((f, i) => (
                <p key={i} className="text-xs text-amber-700 flex gap-1.5">
                  <span>⚠️</span>
                  <span>{f.message} — {f.mitigation}</span>
                </p>
              ))}
            </div>
          )}
        </motion.div>

        {/* Adjustment chat */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.4 }}
          className="bg-white rounded-2xl border border-gray-100 p-4 mb-4"
        >
          <p className="text-sm text-gray-400 mb-2">
            {adjusting ? '正在根据你的反馈调整方案…' : '不满意？告诉我你想怎么调整'}
          </p>
          <div className="flex gap-2">
            <input
              className="flex-1 px-4 py-2 rounded-xl border border-gray-200 text-sm outline-none focus:border-brand-300 disabled:bg-gray-50 disabled:text-gray-400"
              placeholder={adjusting ? '调整中…' : '比如：换一家近点的餐厅…'}
              value={adjustText}
              onChange={(e) => setAdjustText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && adjustText.trim() && !adjusting) {
                  handleAdjust();
                }
              }}
              disabled={adjusting}
            />
            <button
              className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${
                adjusting
                  ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                  : 'bg-brand-500 text-white hover:bg-brand-600 active:scale-95'
              }`}
              onClick={handleAdjust}
              disabled={adjusting || !adjustText.trim()}
            >
              {adjusting ? (
                <span className="inline-flex items-center gap-1">
                  <motion.span animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}>⏳</motion.span>
                </span>
              ) : '调整'}
            </button>
          </div>
          {adjusting && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="mt-3 flex items-center gap-2 text-sm text-brand-500"
            >
              <motion.span
                animate={{ opacity: [0.4, 1, 0.4] }}
                transition={{ repeat: Infinity, duration: 1.5 }}
              >
                AI 正在重新搜索和规划…
              </motion.span>
            </motion.div>
          )}
        </motion.div>

        {/* CTA buttons */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
          className="space-y-3"
        >
          <button
            className="w-full py-4 bg-brand-500 text-white rounded-full font-semibold text-lg hover:bg-brand-600 transition-all active:scale-[0.98] shadow-sm"
            onClick={() => onConfirm(selectedVariantId || undefined)}
          >
            ⚡ 一键确认，全部预订
          </button>

          <div className="flex gap-3">
            <button
              onClick={handleSaveLater}
              className="flex-1 py-3 bg-gray-50 text-gray-500 rounded-full text-sm font-medium hover:bg-gray-100 transition-colors active:scale-[0.98] border border-gray-100"
            >
              💾 先保存，稍后执行
            </button>
            {plan.alternatives.length > 1 && (
              <button
                onClick={() => {
                  const currentIdx = plan.alternatives.findIndex((a) => a.id === selectedVariantId);
                  const nextIdx = (currentIdx + 1) % plan.alternatives.length;
                  onSelectVariant(plan.alternatives[nextIdx].id);
                }}
                className="flex-1 py-3 bg-gray-50 text-gray-500 rounded-full text-sm font-medium hover:bg-gray-100 transition-colors active:scale-[0.98] border border-gray-100"
              >
                🔄 换个方案看看
              </button>
            )}
          </div>

          <AnimatePresence>
            {showSaveTip && (
              <motion.p
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="text-center text-sm text-brand-500 font-medium"
              >
                ✅ 方案已保存，可从首页继续
              </motion.p>
            )}
          </AnimatePresence>
        </motion.div>
      </div>
    </div>
  );
}
