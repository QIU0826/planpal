// Quality check utility functions

interface PlanPhase {
  time_slot: string;
  duration_minutes: number;
  travel_from_previous?: number;
  poi_name: string;
}

interface ConsistencyCheck {
  is_feasible: boolean;
  total_travel_minutes: number;
  total_activity_minutes: number;
  remaining_buffer_minutes: number;
  warnings: string[];
}

export function validateTimeline(
  phases: PlanPhase[],
  timeWindowMinutes: number
): ConsistencyCheck {
  let totalActivity = 0;
  let totalTravel = 0;
  const warnings: string[] = [];

  for (const p of phases) {
    totalActivity += p.duration_minutes;
    totalTravel += p.travel_from_previous || 0;
  }

  const total = totalActivity + totalTravel;
  const buffer = timeWindowMinutes - total;
  const is_feasible = buffer >= 0;

  if (!is_feasible) {
    warnings.push(`行程超出时间窗口${Math.abs(buffer)}分钟，建议缩短某段活动或减少项目`);
  }
  if (buffer > 0 && buffer < 15) {
    warnings.push(`缓冲时间仅${buffer}分钟，建议预留更多缓冲`);
  }

  return {
    is_feasible,
    total_travel_minutes: totalTravel,
    total_activity_minutes: totalActivity,
    remaining_buffer_minutes: Math.max(0, buffer),
    warnings,
  };
}

export function checkConflict(phases: PlanPhase[]): string[] {
  const warnings: string[] = [];

  for (let i = 0; i < phases.length - 1; i++) {
    const curr = phases[i];
    const next = phases[i + 1];

    if (curr.travel_from_previous !== undefined && next.travel_from_previous !== undefined) {
      // Check for unrealistic travel
      if (next.travel_from_previous < 2 && curr.poi_name !== next.poi_name) {
        // OK, walking distance
      }
    }
  }

  // Check for alcohol + driving
  const hasAlcohol = phases.some((p) =>
    ['酒吧', '精酿', '啤酒'].some((kw) => p.poi_name.includes(kw))
  );
  if (hasAlcohol) {
    warnings.push('行程含酒类消费，提醒：开车不喝酒');
  }

  return warnings;
}

export function auditPrice(phases: PlanPhase[], budgetLevel: number): { total: number; warnings: string[] } {
  const total = phases.reduce((sum, _p) => sum + 0, 0); // Simplified
  const warnings: string[] = [];

  const budgetLimits = { 1: 300, 2: 800, 3: Infinity };
  const limit = budgetLimits[budgetLevel as keyof typeof budgetLimits] || Infinity;

  if (total > limit * 0.9) {
    warnings.push(`费用接近预算上限，可考虑替换部分项目`);
  }

  return { total, warnings };
}
