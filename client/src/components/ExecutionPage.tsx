import { motion, AnimatePresence } from 'framer-motion';
import { useMemo } from 'react';

interface Props {
  sseLog: { type: string; data: any; ts: number }[];
}

interface StepState {
  poi_name: string;
  status: 'pending' | 'running' | 'success' | 'replaced' | 'failed' | 'skipped';
  detail?: string;
  reservation_id?: string;
}

export default function ExecutionPage({ sseLog }: Props) {
  const steps = useMemo(() => {
    const result: StepState[] = [];
    const seen = new Set<string>();

    for (const entry of sseLog) {
      switch (entry.type) {
        case 'execution_start':
          // Initialize pending steps
          for (let i = 0; i < entry.data.total_steps; i++) {
            result.push({ poi_name: `第${i + 1}步`, status: 'pending' });
          }
          break;
        case 'execution_progress':
          if (entry.data.status) {
            const name = entry.data.status.replace('正在预订 ', '').replace('...', '');
            if (!seen.has(name)) {
              seen.add(name);
              const existing = result.find(s => s.poi_name === name);
              if (existing) {
                existing.status = 'running';
              } else {
                result.push({ poi_name: name, status: 'running' });
              }
            }
          }
          break;
        case 'reservation_success':
          const successName = entry.data.poi_name;
          const sStep = result.find(s => s.poi_name === successName || s.status === 'running');
          if (sStep) {
            sStep.poi_name = successName;
            sStep.status = 'success';
            sStep.reservation_id = entry.data.reservation_id;
            sStep.detail = '预订成功';
          } else if (!seen.has(successName)) {
            seen.add(successName);
            result.push({ poi_name: successName, status: 'success', reservation_id: entry.data.reservation_id, detail: '预订成功' });
          }
          break;
        case 'reservation_replaced':
          const replName = entry.data.replacement;
          const rStep = result.find(s => s.poi_name === entry.data.original || s.status === 'running');
          if (rStep) {
            rStep.poi_name = replName;
            rStep.status = 'replaced';
            rStep.detail = entry.data.reason || '已替换';
            rStep.reservation_id = entry.data.reservation_id;
          } else {
            result.push({ poi_name: replName, status: 'replaced', detail: entry.data.reason, reservation_id: entry.data.reservation_id });
          }
          break;
        case 'reservation_failed':
          const fStep = result.find(s => s.poi_name === entry.data.original || s.status === 'running');
          if (fStep) {
            fStep.status = 'failed';
            fStep.detail = entry.data.error || '预订失败';
          }
          break;
      }
    }

    // Fill in from execution_complete data
    const completeEvent = sseLog.find(e => e.type === 'execution_complete' || e.type === 'done');
    if (completeEvent) {
      const executedSteps = completeEvent.data.executed_steps || completeEvent.data.result?.executed_steps || [];
      for (const es of executedSteps) {
        const existing = result.find(s => s.poi_name === es.poi_name);
        if (existing) {
          existing.status = es.success ? (es.action === 'skip' ? 'skipped' : 'success') : 'failed';
          existing.detail = es.details || existing.detail;
          existing.reservation_id = es.reservation_id || existing.reservation_id;
        } else if (es.poi_name) {
          result.push({
            poi_name: es.poi_name,
            status: es.success ? (es.action === 'skip' ? 'skipped' : 'success') : 'failed',
            detail: es.details,
            reservation_id: es.reservation_id,
          });
        }
      }
    }

    return result;
  }, [sseLog]);

  const isComplete = sseLog.some(e => e.type === 'execution_complete' || e.type === 'done');
  const doneCount = steps.filter(s => ['success', 'replaced', 'skipped'].includes(s.status)).length;
  const totalCount = steps.length || 3;

  const statusConfig: Record<string, { emoji: string; color: string; bg: string }> = {
    pending:  { emoji: '○', color: 'text-gray-300', bg: 'bg-gray-50' },
    running:  { emoji: '●', color: 'text-brand-500', bg: 'bg-brand-50' },
    success:  { emoji: '✅', color: 'text-teal-600', bg: 'bg-teal-50' },
    replaced: { emoji: '🔄', color: 'text-amber-600', bg: 'bg-amber-50' },
    failed:   { emoji: '❌', color: 'text-red-500', bg: 'bg-red-50' },
    skipped:  { emoji: '⏭️', color: 'text-gray-400', bg: 'bg-gray-50' },
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-md">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center mb-8"
        >
          <motion.div
            animate={isComplete ? { scale: [1, 1.15, 1] } : { rotate: [0, 0, 0] }}
            transition={isComplete ? { duration: 0.6 } : {}}
            className="text-5xl mb-4"
          >
            {isComplete ? '🎉' : '⚡'}
          </motion.div>
          <h2 className="text-2xl font-bold text-gray-800 mb-2">
            {isComplete ? '全部预订完成！' : '正在为你执行预订…'}
          </h2>
          <p className="text-sm text-gray-400">
            {isComplete
              ? `${doneCount}/${totalCount} 项已确认`
              : `已完成 ${doneCount}/${totalCount}`}
          </p>
        </motion.div>

        {/* Steps */}
        <div className="space-y-2 mb-8">
          <AnimatePresence>
            {steps.map((step, i) => {
              const config = statusConfig[step.status] || statusConfig.pending;
              const isActive = step.status === 'running';
              return (
                <motion.div
                  key={step.poi_name + i}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.08 }}
                  className={`flex items-center gap-3 px-4 py-3 rounded-xl border transition-colors ${
                    isActive ? 'border-brand-200 bg-brand-50' : 'border-gray-100 bg-white'
                  }`}
                >
                  <motion.span
                    className="text-lg shrink-0"
                    animate={isActive ? { scale: [1, 1.2, 1] } : {}}
                    transition={isActive ? { repeat: Infinity, duration: 1.2 } : {}}
                  >
                    {config.emoji}
                  </motion.span>
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm font-medium ${config.color}`}>
                      {step.poi_name}
                    </p>
                    {step.detail && (
                      <p className="text-xs text-gray-400 mt-0.5 truncate">{step.detail}</p>
                    )}
                  </div>
                  {step.reservation_id && (
                    <span className="text-xs text-gray-300 font-mono shrink-0">
                      #{step.reservation_id.slice(0, 6)}
                    </span>
                  )}
                </motion.div>
              );
            })}
          </AnimatePresence>

          {/* Fill remaining slots if no steps parsed */}
          {steps.length === 0 && (
            <>
              {['正在联系商家…', '确认库存中…', '生成预订凭证…'].map((msg, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: i * 0.3 }}
                  className="flex items-center gap-3 px-4 py-3 rounded-xl border border-gray-100 bg-white"
                >
                  <motion.span
                    className="text-lg shrink-0"
                    animate={i === 0 ? { scale: [1, 1.2, 1] } : {}}
                    transition={{ repeat: Infinity, duration: 1.2 }}
                  >
                    {i === 0 ? '●' : '○'}
                  </motion.span>
                  <p className="text-sm text-gray-400">{msg}</p>
                </motion.div>
              ))}
            </>
          )}
        </div>

        {/* Progress bar */}
        <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden mb-6">
          <motion.div
            className="h-full bg-gradient-to-r from-brand-400 to-teal-400 rounded-full"
            initial={{ width: '0%' }}
            animate={{ width: `${totalCount > 0 ? (doneCount / totalCount) * 100 : 33}%` }}
            transition={{ duration: 0.5 }}
          />
        </div>

        {isComplete && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center"
          >
            <p className="text-sm text-brand-500 font-medium animate-pulse">
              正在生成分享卡片…
            </p>
          </motion.div>
        )}
      </div>
    </div>
  );
}
