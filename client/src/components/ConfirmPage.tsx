import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { PlanIntent } from '../types';

interface Props {
  intent: PlanIntent | null;
  onConfirm: (selectedTags: string[], customTags: string[]) => void;
  onSkip: () => void;
}

export default function ConfirmPage({ intent, onConfirm, onSkip }: Props) {
  const [customInput, setCustomInput] = useState('');
  const [customTags, setCustomTags] = useState<string[]>([]);

  if (!intent) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-brand-200 border-t-brand-500 rounded-full animate-spin" />
      </div>
    );
  }

  // Build inferred tags from intent
  const inferredTags: { key: string; label: string }[] = [];
  if (intent.inferred.needs_photo_spots) inferredTags.push({ key: 'photo', label: '想要拍照好看' });
  if (intent.inferred.needs_child_seat) inferredTags.push({ key: 'child_seat', label: '需要儿童座椅' });
  if (intent.inferred.needs_rest_breaks) inferredTags.push({ key: 'rest', label: '路程别太赶' });
  if (intent.inferred.pet_friendly) inferredTags.push({ key: 'pet', label: '可以带宠物' });
  if (intent.inferred.dietary_hints.includes('轻食')) inferredTags.push({ key: 'light_food', label: '偏好轻食' });
  if (intent.inferred.dietary_hints.includes('啤酒')) inferredTags.push({ key: 'beer', label: '想喝点酒' });
  if (intent.constraints.preference_tags.includes('亲子')) inferredTags.push({ key: 'family', label: '亲子友好' });
  if (intent.constraints.preference_tags.includes('性价比')) inferredTags.push({ key: 'budget', label: '性价比优先' });
  if (intent.constraints.preference_tags.includes('聚会')) inferredTags.push({ key: 'party', label: '适合聚会' });
  if (intent.constraints.preference_tags.includes('竞技')) inferredTags.push({ key: 'sport', label: '竞技/运动' });

  // Default all inferred tags as selected
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(
    new Set(inferredTags.map((t) => t.key))
  );

  const toggleTag = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const addCustomTag = () => {
    const trimmed = customInput.trim();
    if (trimmed && !customTags.includes(trimmed)) {
      setCustomTags((prev) => [...prev, trimmed]);
    }
    setCustomInput('');
  };

  const removeCustomTag = (tag: string) => {
    setCustomTags((prev) => prev.filter((t) => t !== tag));
  };

  const handleConfirm = () => {
    const selectedLabels = inferredTags
      .filter((t) => selectedKeys.has(t.key))
      .map((t) => t.label);
    onConfirm(selectedLabels, customTags);
  };

  const metaItems = [
    { icon: '👨‍👩‍👧', label: intent.personas.map((p) => p.type).join('、') },
    { icon: '🕑', label: `${intent.time_window.target_date} ${intent.time_window.start_after}开始 · ${intent.time_window.duration_hours}小时` },
    { icon: '📍', label: `离家${intent.geo.radius_km}km内` },
  ];

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-lg">
        <motion.div initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} className="text-center mb-8">
          <h2 className="text-2xl font-bold text-gray-800">确认一下您的需求</h2>
          <p className="text-gray-400 text-sm mt-2">点击标签可取消选择，也可以自己添加偏好</p>
        </motion.div>

        {/* Intent visual card */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="bg-white rounded-2xl border border-gray-100 p-6 mb-6"
        >
          <div className="flex flex-wrap gap-2">
            {metaItems.map((item, i) => (
              <span key={i} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-gray-50 rounded-full text-sm text-gray-700">
                <span>{item.icon}</span>
                <span>{item.label}</span>
              </span>
            ))}
          </div>
        </motion.div>

        {/* Smart tags — toggleable */}
        {inferredTags.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
            className="bg-white rounded-2xl border border-gray-100 p-6 mb-4"
          >
            <p className="text-sm text-gray-400 mb-3">我猜你可能会在意这些（点击可取消）：</p>
            <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto">
              {inferredTags.map((tag) => {
                const selected = selectedKeys.has(tag.key);
                return (
                  <button
                    key={tag.key}
                    className={`px-3 py-1.5 rounded-full text-sm border transition-all active:scale-95 whitespace-nowrap ${
                      selected
                        ? 'bg-brand-50 text-brand-700 border-brand-200'
                        : 'bg-gray-50 text-gray-400 border-gray-200 line-through'
                    }`}
                    onClick={() => toggleTag(tag.key)}
                  >
                    {tag.label}
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}

        {/* Custom tag input */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.35 }}
          className="bg-white rounded-2xl border border-gray-100 p-4 mb-6"
        >
          <p className="text-sm text-gray-400 mb-3">还有别的偏好吗？自己加：</p>

          {/* Existing custom tags */}
          {customTags.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-3">
              <AnimatePresence>
                {customTags.map((tag) => (
                  <motion.span
                    key={tag}
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    exit={{ scale: 0 }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-teal-50 text-teal-700 rounded-full text-sm border border-teal-200"
                  >
                    {tag}
                    <button
                      className="ml-0.5 w-4 h-4 rounded-full bg-teal-200 text-teal-600 text-xs flex items-center justify-center hover:bg-teal-300"
                      onClick={() => removeCustomTag(tag)}
                    >
                      ×
                    </button>
                  </motion.span>
                ))}
              </AnimatePresence>
            </div>
          )}

          <div className="flex gap-2">
            <input
              className="flex-1 px-4 py-2 rounded-xl border border-gray-200 text-sm outline-none focus:border-brand-300 placeholder-gray-300"
              placeholder="例如：要有停车场、想吃川菜..."
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') addCustomTag();
              }}
            />
            <button
              className="px-4 py-2 bg-gray-100 text-gray-600 rounded-xl text-sm hover:bg-gray-200 transition-colors"
              onClick={addCustomTag}
            >
              添加
            </button>
          </div>
        </motion.div>

        {/* Smart question: special occasion */}
        {intent.constraints.preference_tags.some((t) => ['纪念日', '仪式感', '生日'].includes(t)) || intent.constraints.special_occasion ? (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4 }}
            className="bg-white rounded-2xl border border-brand-100 p-4 mb-6"
          >
            <p className="text-sm text-brand-700">
              💡 是否需要在餐厅准备惊喜？
            </p>
            <div className="flex gap-2 mt-2">
              <button
                className="px-4 py-1.5 bg-brand-100 text-brand-700 rounded-full text-xs font-medium hover:bg-brand-200 transition-colors"
                onClick={() => {
                  if (!customTags.includes('需要蛋糕')) {
                    setCustomTags((prev) => [...prev, '需要蛋糕']);
                  }
                }}
              >
                需要蛋糕
              </button>
              <button
                className="px-4 py-1.5 bg-brand-100 text-brand-700 rounded-full text-xs font-medium hover:bg-brand-200 transition-colors"
                onClick={() => {
                  if (!customTags.includes('需要鲜花')) {
                    setCustomTags((prev) => [...prev, '需要鲜花']);
                  }
                }}
              >
                需要鲜花
              </button>
            </div>
          </motion.div>
        ) : null}

        <button
          className="w-full py-4 bg-brand-500 text-white rounded-full font-medium text-lg hover:bg-brand-600 transition-colors active:scale-[0.98]"
          onClick={handleConfirm}
        >
          就这些，开始规划
        </button>
        <button className="w-full py-3 text-gray-400 text-sm mt-2 hover:text-gray-500" onClick={onSkip}>
          跳过，直接规划
        </button>
      </div>
    </div>
  );
}
