import { createSession, getSession, updateSession } from './session';
import { runUnderstander, runUnderstanderDemo } from './understander';
import { runPlanner, runPlannerDemo } from './planner';
import { runExecutor } from './executor';
import { runAdjuster } from './adjuster';
import { broadcast } from './sse';

export async function parseIntent(
  rawInput: string,
  demoMode: boolean,
  demoScenario?: string,
  geoLocation?: { lat: number; lng: number }
): Promise<string> {
  const session = createSession(demoMode, demoScenario);
  updateSession(session.id, { raw_input: rawInput, geo_location: geoLocation, geo_granted: true, step: 1 });
  broadcast(session.id, 'session_start', { session_id: session.id });

  updateSession(session.id, { step: 2 });
  broadcast(session.id, 'step_change', { from: 1, to: 2, label: '正在理解您的需求...' });

  let intent: any;
  if (demoMode && demoScenario) {
    intent = runUnderstanderDemo(demoScenario as any);
    await sleep(600);
  } else {
    intent = await runUnderstander(rawInput);
  }
  updateSession(session.id, { intent });
  broadcast(session.id, 'intent_parsed', { intent });

  // For demo mode, auto-continue to planning
  if (demoMode && demoScenario) {
    updateSession(session.id, { step: 3 });
    broadcast(session.id, 'step_change', { from: 2, to: 3, label: '正在搜索和规划...' });
    const plan = await runPlannerDemo(demoScenario as any, session.id);
    updateSession(session.id, { plan, selected_variant_id: plan.alternatives[0]?.id, step: 4 });
    broadcast(session.id, 'step_change', { from: 3, to: 4, label: '方案已生成，等待您的确认' });
  }
  // For custom mode, pause here — wait for frontend to call continueToPlanning

  return session.id;
}

export async function continueToPlanning(
  sessionId: string,
  selectedTags: string[] = [],
  customTags: string[] = []
): Promise<any> {
  const session = getSession(sessionId);
  if (!session) throw new Error('Session not found');
  if (!session.intent) throw new Error('No intent found — call parseIntent first');

  // Merge user-selected tags and custom tags into intent
  if (selectedTags.length > 0 || customTags.length > 0) {
    const mergedTags = [...new Set([
      ...session.intent.constraints.preference_tags,
      ...selectedTags,
      ...customTags,
    ])];
    session.intent.constraints.preference_tags = mergedTags;
    updateSession(sessionId, { intent: session.intent });
  }

  // Parse custom tags for time/duration hints
  for (const tag of customTags) {
    if (/从早玩到晚|全天|一整天/.test(tag)) {
      session.intent.time_window.start_after = '09:00';
      session.intent.time_window.duration_hours = 10;
    }
    if (/早点|早一点|早些|上午开始/.test(tag)) {
      session.intent.time_window.start_after = '10:00';
    }
    if (/晚点|晚些|傍晚|晚上/.test(tag)) {
      session.intent.time_window.start_after = '18:00';
    }
    if (/半天|短一点|短些|两三.*小时/.test(tag)) {
      session.intent.time_window.duration_hours = 3;
    }
  }
  updateSession(sessionId, { intent: session.intent });

  updateSession(sessionId, { step: 3 });
  broadcast(sessionId, 'step_change', { from: 2, to: 3, label: '正在搜索和规划...' });

  let plan: any;
  if (session.demo_mode && session.demo_scenario) {
    plan = await runPlannerDemo(session.demo_scenario as any, sessionId);
  } else {
    plan = await runPlanner(session.intent, sessionId, session.geo_location);
  }

  updateSession(sessionId, { plan, selected_variant_id: plan.alternatives[0]?.id, step: 4 });
  broadcast(sessionId, 'step_change', { from: 3, to: 4, label: '方案已生成，等待您的确认' });
  broadcast(sessionId, 'plan_ready', plan);

  return plan;
}

// Legacy combined function — used by demo which auto-continues
export async function startPipeline(
  rawInput: string,
  demoMode: boolean,
  demoScenario?: string,
  geoLocation?: { lat: number; lng: number }
): Promise<string> {
  return parseIntent(rawInput, demoMode, demoScenario, geoLocation);
}

export async function confirmAndExecute(sessionId: string, variantId?: string): Promise<any> {
  const session = getSession(sessionId);
  if (!session) throw new Error('Session not found');

  const plan = session.plan;
  if (!plan) throw new Error('No plan found');

  const variant = variantId
    ? plan.alternatives.find((a: any) => a.id === variantId)
    : plan.alternatives[plan.recommended_index || 0];

  if (!variant) throw new Error('Variant not found');

  updateSession(sessionId, { step: 5, selected_variant_id: variant.id });
  broadcast(sessionId, 'step_change', { from: 4, to: 5, label: '正在执行预订...' });

  updateSession(sessionId, { step: 6 });
  const result = await runExecutor(
    variant,
    sessionId,
    session.intent?.personas?.length || 3,
    session.intent?.time_window?.target_date || new Date().toISOString().split('T')[0]
  );

  updateSession(sessionId, { execution_result: result, step: 6 });
  broadcast(sessionId, 'done', { plan_id: sessionId, result });

  return result;
}

export async function adjustPlan(sessionId: string, adjustment: string): Promise<any> {
  const session = getSession(sessionId);
  if (!session || !session.plan) throw new Error('No plan to adjust');

  session.adjustments.push({ text: adjustment, timestamp: new Date().toISOString() });
  updateSession(sessionId, { adjustments: session.adjustments });

  broadcast(sessionId, 'adjustment_received', { adjustment });

  // Use Adjuster Agent to intelligently parse feedback
  const adjustResult = await runAdjuster(adjustment, session.plan, session.intent);
  broadcast(sessionId, 'adjustment_analyzed', { result: adjustResult });

  // Modify intent based on adjuster output
  const modifiedIntent = {
    ...session.intent,
    constraints: {
      ...session.intent.constraints,
      preference_tags: [...session.intent.constraints.preference_tags],
      explicit_exclusions: [
        ...(session.intent.constraints.explicit_exclusions || []),
        ...Object.values(adjustResult.phase_overrides).flatMap((o: any) => o.exclude_poi_keywords || []),
      ],
    },
    // Pass adjuster context to planner
    _adjustment: adjustResult,
  };

  // Remove excluded tags and add included tags
  for (const override of Object.values(adjustResult.phase_overrides) as any[]) {
    if (override.exclude_tags) {
      modifiedIntent.constraints.preference_tags = modifiedIntent.constraints.preference_tags.filter(
        (t: string) => !override.exclude_tags.includes(t)
      );
    }
    if (override.include_tags) {
      modifiedIntent.constraints.preference_tags.push(...override.include_tags);
    }
  }
  modifiedIntent.constraints.preference_tags = [...new Set(modifiedIntent.constraints.preference_tags)];

  // Apply global overrides
  if (adjustResult.global_overrides?.budget_level) {
    modifiedIntent.constraints.budget_level = adjustResult.global_overrides.budget_level;
  }

  const plan = await runPlanner(modifiedIntent, sessionId, session.geo_location, adjustment, session.plan);
  updateSession(sessionId, { plan, intent: modifiedIntent });
  broadcast(sessionId, 'plan_ready', plan);

  return plan;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
