import { SharePlanInput, SharePlanOutput } from '../types';

export function sharePlan(input: SharePlanInput): SharePlanOutput {
  const lines = input.phases.map(
    (p) => `${p.time} ${p.activity} @${p.venue_name}${p.reservation_id ? ' ✅已预订' : ''}`
  );
  const summaryText = `${input.date}：${lines.join(' → ')}`;

  return {
    success: true,
    share_url: `https://planpal.demo/share/${Date.now().toString(36)}`,
    image_url: `https://planpal.demo/card/${Date.now().toString(36)}.png`,
    summary_text: summaryText,
  };
}
