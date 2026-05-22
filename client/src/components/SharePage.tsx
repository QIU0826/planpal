import { useState, useRef, useCallback } from 'react';
import { motion } from 'framer-motion';
import { ExecutedStep } from '../types';

function getChecklistItems(weather: { condition: string; outdoor_suitable: boolean; temperature?: { min: number; max: number } }): string[] {
  const items: string[] = ['📱 手机充满电', '🔋 充电宝'];
  const maxTemp = weather.temperature?.max || 25;
  const minTemp = weather.temperature?.min || 18;

  if (weather.outdoor_suitable) {
    if (maxTemp >= 28) {
      items.push('🧴 防晒霜', '🕶️ 墨镜', '💧 水壶');
    }
    if (weather.condition === 'sunny') {
      items.push('🧢 遮阳帽');
    }
    if (minTemp <= 18) {
      items.push('🧥 薄外套');
    }
  } else {
    items.push('☂️ 雨伞', '👟 防滑鞋');
  }
  return items;
}

function getWeatherEmoji(condition?: string): string {
  switch (condition) {
    case 'sunny': return '☀️';
    case 'cloudy': return '⛅';
    case 'rainy': return '🌧️';
    default: return '🌤️';
  }
}

interface Props {
  sessionId?: string;
  executedSteps: ExecutedStep[];
  summary: any;
  weather?: { condition: string; outdoor_suitable: boolean; summary: string; temperature?: { min: number; max: number } };
  onReset: () => void;
}

export default function SharePage({ sessionId, executedSteps, summary, weather, onReset }: Props) {
  const [copied, setCopied] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [generatingPoster, setGeneratingPoster] = useState(false);
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const posterCanvasRef = useRef<HTMLCanvasElement>(null);

  const shareText = executedSteps
    .filter((s) => s.success)
    .map((s) => `${s.replaced_to || s.poi_name}${s.reservation_id ? ' ✅' : ''}`)
    .join(' → ');

  const handleCopyLink = async () => {
    // If we already have a share URL, just copy it
    if (shareUrl) {
      try {
        await navigator.clipboard.writeText(shareUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch {
        fallbackCopy(shareUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
      return;
    }

    // Generate share URL via backend
    if (sessionId) {
      try {
        const res = await fetch(`/api/plan/share/${sessionId}`, { method: 'POST' });
        const data = await res.json();
        if (data.share_token) {
          const url = `${window.location.origin}/share/${data.share_token}`;
          setShareUrl(url);
          try {
            await navigator.clipboard.writeText(url);
          } catch {
            fallbackCopy(url);
          }
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
          return;
        }
      } catch {
        // Fallback: copy text summary
      }
    }

    // Fallback: copy text summary
    const fullText = `PlanPal周末行程\n${shareText}\n总费用¥${summary?.total_cost || 0}\n— 由PlanPal生成`;
    try {
      await navigator.clipboard.writeText(fullText);
    } catch {
      fallbackCopy(fullText);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShareWechat = useCallback(async () => {
    setGeneratingPoster(true);
    await new Promise((r) => setTimeout(r, 100)); // let UI update

    const canvas = posterCanvasRef.current;
    if (!canvas) {
      setGeneratingPoster(false);
      alert('海报生成失败，请截图分享卡片');
      return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setGeneratingPoster(false);
      return;
    }

    // Canvas poster dimensions — 3:4 ratio for WeChat sharing
    const W = 750;
    const H = 1000;
    canvas.width = W;
    canvas.height = H;

    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#fdf2f8');
    bg.addColorStop(0.4, '#fff7ed');
    bg.addColorStop(1, '#f0f9ff');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Decorative circles
    ctx.fillStyle = 'rgba(251, 146, 60, 0.08)';
    ctx.beginPath();
    ctx.arc(W - 80, 120, 180, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(96, 165, 250, 0.06)';
    ctx.beginPath();
    ctx.arc(60, H - 200, 140, 0, Math.PI * 2);
    ctx.fill();

    // Header
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 48px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PlanPal 周末行程', W / 2, 90);

    // Weather badge
    if (weather) {
      const wxEmoji = getWeatherEmoji(weather.condition);
      const wxText = `${wxEmoji} ${weather.temperature?.min || 18}°C~${weather.temperature?.max || 28}°C  ${weather.summary}`;
      ctx.fillStyle = '#f59e0b';
      ctx.font = '24px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(wxText, W / 2, 140);
    }

    // Divider line
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(80, 170);
    ctx.lineTo(W - 80, 170);
    ctx.stroke();

    // Timeline items
    let y = 230;
    for (let i = 0; i < executedSteps.length; i++) {
      const step = executedSteps[i];
      const isSuccess = step.success;
      const icon = step.success ? '✓' : step.action === 'skip' ? '→' : '!';
      const bgColor = isSuccess ? '#d1fae5' : '#fef3c7';

      // Circle
      ctx.fillStyle = bgColor;
      ctx.beginPath();
      ctx.arc(90, y + 16, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isSuccess ? '#059669' : '#d97706';
      ctx.font = 'bold 22px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(icon, 90, y + 23);

      // Venue name
      const name = step.replaced_to
        ? `${step.poi_name} → ${step.replaced_to}`
        : step.poi_name;
      ctx.fillStyle = '#1e293b';
      ctx.font = 'bold 28px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(name, 135, y + 12);

      // Status tag
      if (step.reservation_id) {
        ctx.fillStyle = '#e0f2fe';
        const tagW = 80;
        const tagH = 34;
        const tagX = ctx.measureText(name).width + 150;
        roundRect(ctx, tagX, y - 6, tagW, tagH, 17);
        ctx.fill();
        ctx.fillStyle = '#0369a1';
        ctx.font = '20px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillText('已预订', tagX + 12, y + 18);
      }

      // Details
      ctx.fillStyle = '#64748b';
      ctx.font = '22px "PingFang SC", "Microsoft YaHei", sans-serif';
      const detail = step.replace_reason || step.details;
      if (detail && detail.length > 40) {
        ctx.fillText(detail.slice(0, 40) + '...', 135, y + 42);
      } else if (detail) {
        ctx.fillText(detail, 135, y + 42);
      }

      y += 95;
    }

    // Cost summary
    if (summary) {
      y += 10;
      ctx.fillStyle = '#f1f5f9';
      roundRect(ctx, 60, y, W - 120, 70, 16);
      ctx.fill();
      ctx.fillStyle = '#1e293b';
      ctx.font = 'bold 28px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`💰 总费用 ¥${summary.total_cost}`, W / 2, y + 46);
    }

    // Checklist
    if (weather) {
      y += 110;
      const items = getChecklistItems(weather);
      ctx.fillStyle = '#1e293b';
      ctx.font = 'bold 24px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('🎒 出行清单', 80, y);
      y += 30;
      ctx.fillStyle = '#475569';
      ctx.font = '22px "PingFang SC", "Microsoft YaHei", sans-serif';
      let itemX = 80;
      for (const item of items) {
        const itemW = ctx.measureText(item).width + 30;
        if (itemX + itemW > W - 80) {
          itemX = 80;
          y += 40;
        }
        ctx.fillText(item, itemX, y + 24);
        itemX += itemW;
      }
      y += 60;
    }

    // Footer
    ctx.fillStyle = '#94a3b8';
    ctx.font = '20px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('— 由 PlanPal 智能生成 —', W / 2, H - 40);

    // Convert to data URL
    const dataUrl = canvas.toDataURL('image/png');
    setPosterUrl(dataUrl);
    setGeneratingPoster(false);
  }, [executedSteps, summary, weather]);

  const handleDownloadPoster = () => {
    if (!posterUrl) return;
    const a = document.createElement('a');
    a.href = posterUrl;
    a.download = 'PlanPal周末行程.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-lg">
        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="text-center mb-8"
        >
          <div className="text-5xl mb-4">✅</div>
          <h2 className="text-2xl font-bold text-gray-800">全部预订完成！</h2>
          {summary && (
            <p className="text-gray-400 mt-2">
              {summary.succeeded}项预订成功
              {summary.replaced > 0 && `，${summary.replaced}项已自动替换`}
              {summary.phone_confirmation_needed > 0 && `，${summary.phone_confirmation_needed}项需电话确认`}
            </p>
          )}
        </motion.div>

        {/* Execution details */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden mb-6"
        >
          <div className="px-6 py-4 bg-teal-50 border-b border-teal-100">
            <span className="font-medium text-teal-700">执行详情</span>
            {summary && (
              <span className="text-sm text-teal-500 ml-2">
                总计 ¥{summary.total_cost}
              </span>
            )}
          </div>
          <div className="divide-y divide-gray-50">
            {executedSteps.map((step, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.4 + i * 0.1 }}
                className="px-6 py-3 flex items-center gap-3"
              >
                <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                  step.success ? 'bg-teal-100 text-teal-600' : 'bg-amber-100 text-amber-600'
                }`}>
                  {step.success ? '✓' : '!'}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-700">
                    {step.poi_name}
                    {step.replaced_to && (
                      <span className="text-brand-500 ml-1">→ {step.replaced_to}</span>
                    )}
                  </p>
                  <p className="text-xs text-gray-400 truncate">{step.details}</p>
                  {step.replace_reason && (
                    <p className="text-xs text-brand-400 mt-0.5">💡 {step.replace_reason}</p>
                  )}
                </div>
                {step.reservation_id && (
                  <span className="text-xs text-gray-400 shrink-0">{step.reservation_id}</span>
                )}
              </motion.div>
            ))}
          </div>
        </motion.div>

        {/* Weather checklist */}
        {weather && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.5 }}
            className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden mb-6"
          >
            <div className="px-6 py-3 bg-amber-50 border-b border-amber-100">
              <span className="font-medium text-amber-700">🎒 出行清单</span>
              <span className="text-xs text-amber-500 ml-2">
                {weather.outdoor_suitable ? `${weather.temperature?.min || 18}°C~${weather.temperature?.max || 28}°C` : '雨天出行'}
              </span>
            </div>
            <div className="px-6 py-3 grid grid-cols-2 gap-2">
              {getChecklistItems(weather).map((item, i) => (
                <span key={i} className="text-sm text-gray-600">{item}</span>
              ))}
            </div>
          </motion.div>
        )}

        {/* Share card preview — visually rich for screenshot sharing */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.6 }}
          className="bg-gradient-to-br from-rose-50 via-amber-50 to-sky-50 rounded-2xl border border-rose-100 p-6 mb-6 relative overflow-hidden"
        >
          {/* Decorative blobs */}
          <div className="absolute -top-10 -right-10 w-32 h-32 bg-amber-200/20 rounded-full blur-xl" />
          <div className="absolute -bottom-8 -left-8 w-28 h-28 bg-sky-200/20 rounded-full blur-xl" />

          <div className="relative">
            <p className="text-xs text-gray-400 mb-3 font-medium tracking-wide uppercase">分享卡片预览</p>

            {/* Card header */}
            <div className="text-center mb-4">
              <p className="text-lg font-bold text-gray-800">PlanPal 周末行程</p>
              {weather && (
                <p className="text-sm text-amber-600 mt-1">
                  {getWeatherEmoji(weather.condition)} {weather.summary}
                </p>
              )}
            </div>

            {/* Timeline */}
            <div className="space-y-3 mb-4">
              {executedSteps.filter((s) => s.success).map((step, i) => (
                <div key={i} className="flex items-center gap-3 bg-white/70 rounded-xl px-4 py-2.5">
                  <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-xs font-bold ${
                    step.success ? 'bg-teal-100 text-teal-600' : 'bg-amber-100 text-amber-600'
                  }`}>
                    {i + 1}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-gray-800">
                      {step.replaced_to || step.poi_name}
                    </p>
                  </div>
                  {step.reservation_id && (
                    <span className="text-xs bg-teal-50 text-teal-600 px-2 py-0.5 rounded-full font-medium">✅</span>
                  )}
                </div>
              ))}
            </div>

            {/* Cost footer */}
            <div className="flex justify-between items-center bg-white/60 rounded-xl px-4 py-2.5">
              <span className="text-sm text-gray-500">总费用</span>
              <span className="text-lg font-bold text-brand-500">¥{summary?.total_cost || 0}</span>
            </div>

            <p className="text-center text-xs text-gray-400 mt-3">— 由 PlanPal 智能生成 —</p>
          </div>
        </motion.div>

        {/* Poster preview (shown after generation) */}
        {posterUrl && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="mb-6"
          >
            <p className="text-xs text-gray-400 mb-2 text-center">📸 分享海报已生成，长按保存或点击下载</p>
            <img
              src={posterUrl}
              alt="PlanPal周末行程海报"
              className="w-full rounded-2xl shadow-lg border border-gray-100 cursor-pointer"
              onClick={handleDownloadPoster}
            />
            <button
              onClick={handleDownloadPoster}
              className="w-full mt-3 py-2.5 bg-brand-500 text-white rounded-full text-sm font-medium hover:bg-brand-600 transition-colors active:scale-[0.98]"
            >
              💾 保存海报图片
            </button>
          </motion.div>
        )}

        {/* Hidden canvas for poster generation */}
        <canvas ref={posterCanvasRef} className="hidden" />

        {/* Actions */}
        <div className="flex gap-3 mb-3">
          <button
            className="flex-1 py-3 bg-white border border-gray-200 rounded-full text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors active:scale-[0.98]"
            onClick={handleCopyLink}
          >
            {copied ? '✅ 链接已复制' : '📋 复制链接'}
          </button>
          <button
            className="flex-1 py-3 bg-white border border-gray-200 rounded-full text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors active:scale-[0.98]"
            onClick={handleShareWechat}
            disabled={generatingPoster}
          >
            {generatingPoster ? '⏳ 生成中...' : posterUrl ? '🔄 重新生成' : '💬 生成分享海报'}
          </button>
        </div>

        {/* Share URL display */}
        {shareUrl && (
          <motion.p
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center text-xs text-gray-400 mb-3 truncate px-4"
          >
            分享链接：{shareUrl}
          </motion.p>
        )}

        <button
          className="w-full py-3 text-gray-400 text-sm hover:text-gray-500"
          onClick={onReset}
        >
          🔄 重新规划
        </button>
      </div>
    </div>
  );
}

function fallbackCopy(text: string) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  document.body.removeChild(ta);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}
