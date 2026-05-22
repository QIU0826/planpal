import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

interface Props {
  sseLog: { type: string; data: any; ts: number }[];
}

interface Moment {
  id: number;
  emoji: string;
  text: string;
  detail?: string;
  ts: number;
}

function buildMoments(log: { type: string; data: any; ts: number }[]): Moment[] {
  const moments: Moment[] = [];
  let id = 0;

  // Initial moment
  if (log.length <= 1) {
    moments.push({ id: id++, emoji: '🌟', text: '正在为你规划一个美好的周末…', ts: Date.now() });
    return moments;
  }

  for (const entry of log) {
    const { type, data } = entry;

    switch (type) {
      case 'weather_result': {
        const w = data;
        if (w.outdoor_suitable) {
          moments.push({
            id: id++, emoji: '☀️',
            text: `周六天气晴好，${w.temperature?.min || 20}°C~${w.temperature?.max || 28}°C，适合户外活动`,
            detail: w.summary,
            ts: entry.ts,
          });
        } else {
          moments.push({
            id: id++, emoji: '🌧️',
            text: '检测到降雨，已自动帮你切换为室内方案',
            detail: w.summary,
            ts: entry.ts,
          });
        }
        break;
      }
      case 'weather_alert': {
        moments.push({
          id: id++, emoji: '🔄',
          text: data.message || '天气有变，自动调整方案中…',
          ts: entry.ts,
        });
        break;
      }
      case 'fallback_triggered': {
        moments.push({
          id: id++, emoji: '💡',
          text: `${data.original}${data.reason}，但别担心～`,
          detail: `已为你换成「${data.replacement}」— ${data.why}`,
          ts: entry.ts,
        });
        break;
      }
      case 'surprise_found': {
        moments.push({
          id: id++, emoji: '💎',
          text: data.message || '发现了一个隐藏好去处！',
          detail: data.poi ? `${data.poi.name} — 评分${data.poi.rating}` : '',
          ts: entry.ts,
        });
        break;
      }
      case 'phase_decided': {
        const poi = data.selected_poi || data;
        const phase = data.phase;
        const phaseLabels = ['', '第一站', '第二站 · 吃顿饭', '第三站 · 饭后消食'];
        const label = phaseLabels[phase] || `第${phase}站`;

        // Build RAG score detail line
        let ragDetail = '';
        if (data.rag_total != null) {
          const parts: string[] = [];
          if (data.rag_semantic != null) parts.push(`语义${(data.rag_semantic * 100).toFixed(0)}%`);
          if (data.rag_tag != null && data.rag_tag > 0) parts.push(`标签${(data.rag_tag * 100).toFixed(0)}%`);
          if (data.rag_geo != null) parts.push(`距离${(data.rag_geo * 100).toFixed(0)}%`);
          ragDetail = `🧠 RAG综合匹配 ${(data.rag_total * 100).toFixed(0)}%` + (parts.length ? ` (${parts.join('+')})` : '');
        }

        if (data.reason === '保持不变') {
          moments.push({
            id: id++, emoji: '📍',
            text: `${label}：${poi.name}（保持不变）`,
            ts: entry.ts,
          });
        } else {
          const name = poi.name || '';
          const reason = data.reason || '';
          moments.push({
            id: id++, emoji: phase === 2 ? '🍜' : phase === 3 ? '🎨' : '📍',
            text: `${label}：${name}`,
            detail: reason + (ragDetail ? `\n${ragDetail}` : ''),
            ts: entry.ts,
          });
        }
        break;
      }
      case 'search_start': {
        const phaseLabels = ['', '正在搜索好玩的地方…', '正在物色合适的餐厅…', '正在找个饭后好去处…'];
        const phase = data.phase || 1;
        moments.push({
          id: id++, emoji: '🔍',
          text: phaseLabels[phase] || '搜索中…',
          detail: data.category,
          ts: entry.ts,
        });
        break;
      }
      case 'plan_ready': {
        const plan = data;
        const count = plan.alternatives?.length || 1;
        moments.push({
          id: id++, emoji: '✨',
          text: count > 1
            ? `方案已就绪！为你准备了 ${count} 个方案供选择`
            : '方案已就绪！点击查看你的专属周末计划',
          ts: entry.ts,
        });
        break;
      }
    }
  }

  return moments;
}

export default function PlanningPage({ sseLog }: Props) {
  const [visibleMoments, setVisibleMoments] = useState<Moment[]>([]);
  const [allMoments, setAllMoments] = useState<Moment[]>([]);

  useEffect(() => {
    const moments = buildMoments(sseLog);
    setAllMoments(moments);
    // Reveal moments one by one with a stagger
    if (moments.length > visibleMoments.length) {
      const timer = setTimeout(() => {
        setVisibleMoments(moments);
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [sseLog.length]);

  const isComplete = sseLog.some((e) => e.type === 'plan_ready');
  const hasWeather = sseLog.some((e) => e.type === 'weather_result');
  const decidedCount = sseLog.filter((e) => e.type === 'phase_decided').length;
  const totalPhases = 3;

  // Progress: start at 5%, weather adds 10%, each phase adds 25%, complete = 100%
  const progress = isComplete ? 100 : 5 + (hasWeather ? 10 : 0) + decidedCount * 25;

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-8 bg-gradient-to-b from-brand-50/30 to-white">
      <div className="w-full max-w-lg">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center mb-8"
        >
          <motion.div
            animate={isComplete ? { scale: [1, 1.15, 1] } : { rotate: [0, 0, 0] }}
            transition={isComplete ? { duration: 0.6 } : {}}
            className="text-5xl mb-4"
          >
            {isComplete ? '✨' : '🧳'}
          </motion.div>
          <h2 className="text-2xl font-bold text-gray-800 mb-2">
            {isComplete ? '方案已就绪！' : '正在为你规划周末行程…'}
          </h2>
          {!isComplete && (
            <p className="text-sm text-gray-400">
              {decidedCount === 0 ? 'AI 正在分析你的需求，稍等几秒就好' : `已找到 ${decidedCount} 个目的地，还在继续…`}
            </p>
          )}
        </motion.div>

        {/* Progress bar */}
        <div className="mb-6 px-2">
          <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
            <motion.div
              className="h-full bg-gradient-to-r from-brand-400 to-brand-500 rounded-full"
              initial={{ width: '5%' }}
              animate={{ width: `${progress}%` }}
              transition={{ duration: 0.8, ease: 'easeOut' }}
            />
          </div>
          {!isComplete && (
            <p className="text-xs text-gray-400 text-center mt-1.5">
              {progress < 20 ? '刚开始…' : progress < 50 ? '进行中…' : progress < 80 ? '快了…' : '马上好…'}
            </p>
          )}
        </div>

        {/* Moments feed */}
        <div className="space-y-3 mb-8">
          <AnimatePresence mode="popLayout">
            {visibleMoments.map((moment, i) => {
              const isLatest = i === visibleMoments.length - 1;
              return (
                <motion.div
                  key={moment.id}
                  initial={{ opacity: 0, y: 16, scale: 0.96 }}
                  animate={{
                    opacity: 1,
                    y: 0,
                    scale: 1,
                  }}
                  transition={{ duration: 0.4, delay: i * 0.05 }}
                  className={`flex gap-3 items-start ${isLatest && !isComplete ? '' : ''}`}
                >
                  <motion.span
                    className="text-2xl shrink-0 mt-0.5"
                    animate={isLatest && !isComplete ? { scale: [1, 1.2, 1] } : {}}
                    transition={{ repeat: isLatest && !isComplete ? Infinity : 0, duration: 2 }}
                  >
                    {moment.emoji}
                  </motion.span>
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm leading-relaxed ${isLatest ? 'text-gray-800 font-medium' : 'text-gray-500'}`}>
                      {moment.text}
                    </p>
                    {moment.detail && (
                      <p className={`text-xs mt-0.5 leading-relaxed ${isLatest ? 'text-gray-500' : 'text-gray-400'}`}>
                        {moment.detail}
                      </p>
                    )}
                  </div>
                  {isLatest && !isComplete && (
                    <motion.span
                      animate={{ opacity: [1, 0.3, 1] }}
                      transition={{ repeat: Infinity, duration: 1.2 }}
                      className="text-brand-400 text-lg shrink-0"
                    >
                      …
                    </motion.span>
                  )}
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>

        {/* Complete CTA */}
        {isComplete && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
            className="text-center"
          >
            <p className="text-sm text-brand-500 font-medium animate-pulse">
              正在跳转到方案页…
            </p>
          </motion.div>
        )}
      </div>
    </div>
  );
}
