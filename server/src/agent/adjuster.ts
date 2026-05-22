import { callLLM, loadPrompt, sanitizeJSON } from './llm';

interface PlanPhase {
  order: number;
  poi_name: string;
  poi_id: string;
  activity_type: string;
  time_slot: string;
  highlights?: string[];
  tags?: string[];
  why_selected?: string;
}

interface PlanVariant {
  phases: PlanPhase[];
}

interface PlanResult {
  alternatives: PlanVariant[];
  recommended_index: number;
}

interface AdjustmentOutput {
  intent: string;
  affected_phase_indices: number[];
  phase_overrides: Record<string, {
    activity_type?: string | null;
    include_tags?: string[];
    exclude_tags?: string[];
    exclude_poi_keywords?: string[];
    price_level?: number | null;
    radius_km?: number | null;
  }>;
  global_overrides: Record<string, any>;
  explanation: string;
}

export async function runAdjuster(
  feedback: string,
  plan: PlanResult,
  intent: any
): Promise<AdjustmentOutput> {
  // Try LLM first
  try {
    const systemPrompt = loadPrompt('adjuster');
    const userMessage = buildAdjusterInput(feedback, plan, intent);
    const raw = await callLLM(systemPrompt, userMessage, {
      temperature: 0.2,
      max_tokens: 1024,
      response_format: { type: 'json_object' },
    });
    return JSON.parse(sanitizeJSON(raw));
  } catch {
    console.log('[Adjuster] LLM unavailable, using semantic parser');
    return adjusterFallback(feedback, plan, intent);
  }
}

function buildAdjusterInput(feedback: string, plan: PlanResult, intent: any): string {
  const variant = plan.alternatives[plan.recommended_index || 0];
  const phasesSummary = variant?.phases?.map((p) =>
    `Phase ${p.order}: ${p.activity_type} "${p.poi_name}" (${p.time_slot})`
  ).join('\n') || '';

  return [
    '## 用户原始意图',
    JSON.stringify(intent, null, 2),
    '## 当前方案',
    phasesSummary,
    '## 用户反馈',
    feedback,
    '## 任务',
    '分析用户反馈，判断影响哪些Phase，输出调整指令JSON。',
    '关键原则：只改用户提到的Phase，其他Phase保持不变。',
  ].join('\n');
}

// Smart fallback — semantic grouping, not brittle regex
function adjusterFallback(
  feedback: string,
  plan: PlanResult,
  intent: any
): AdjustmentOutput {
  try {
    const variant = plan.alternatives[plan.recommended_index || 0];
    const phases = variant?.phases || [];
    if (phases.length === 0) {
      return emptyAdjustment(feedback);
    }

    // Phase targeting: which phase is the user talking about?
    const affectedPhases = findAffectedPhases(feedback, phases);
    const overrides: AdjustmentOutput['phase_overrides'] = {};

    for (const idx of affectedPhases) {
      const phase = phases[idx];
      if (phase) {
        overrides[String(idx)] = buildPhaseOverride(feedback, phase, intent);
      }
    }

    // Intent classification
    const adjIntent = classifyIntent(feedback);

    return {
      intent: adjIntent,
      affected_phase_indices: affectedPhases,
      phase_overrides: overrides,
      global_overrides: buildGlobalOverrides(feedback),
      explanation: buildExplanation(feedback, phases, affectedPhases, overrides),
    };
  } catch (e: any) {
    console.error('[Adjuster] Fallback error:', e.message);
    return emptyAdjustment(feedback);
  }
}

function emptyAdjustment(feedback: string): AdjustmentOutput {
  return {
    intent: classifyIntent(feedback),
    affected_phase_indices: [],
    phase_overrides: {},
    global_overrides: buildGlobalOverrides(feedback),
    explanation: `无法精确解析反馈："${feedback}"，已应用全局调整`,
  };
}

function findAffectedPhases(feedback: string, phases: PlanPhase[]): number[] {
  // 1. Try partial POI name match (≥2 overlapping chars)
  for (let i = 0; i < phases.length; i++) {
    const name = phases[i].poi_name;
    for (let len = name.length; len >= 2; len--) {
      for (let start = 0; start + len <= name.length; start++) {
        const sub = name.substring(start, start + len);
        if (sub.length >= 2 && feedback.includes(sub)) {
          return [i];
        }
      }
    }
  }

  // 2. Match by POI tags/highlights/why_selected + exclusion keyword character overlap
  for (let i = 0; i < phases.length; i++) {
    const phase = phases[i];
    const allText = [
      ...(phase.tags || []),
      ...(phase.highlights || []),
      phase.activity_type,
      phase.why_selected || '',
    ].join(' ');
    const keywords = extractKeywords(feedback);
    for (const kw of keywords) {
      if (allText.includes(kw)) return [i];
    }
  }

  // 2.5: Match exclusion keywords against POI names (character-level)
  const exclKw = extractExclusions(feedback);
  for (let i = 0; i < phases.length; i++) {
    const name = phases[i].poi_name;
    for (const kw of exclKw) {
      if (name.includes(kw)) return [i];
      // Character-level overlap for short keywords (e.g. "陶艺" ↔ "陶然手工坊")
      if (kw.length <= 3) {
        let overlap = 0;
        for (const ch of kw) {
          if (name.includes(ch)) overlap++;
        }
        if (overlap >= Math.ceil(kw.length / 2)) return [i];
      }
    }
  }

  // 3. Match by activity type keywords
  if (/吃|餐厅|饭|喝|菜|美食|用餐/.test(feedback)) {
    const idx = phases.findIndex((p) => p.activity_type === '餐饮');
    if (idx >= 0) return [idx];
  }
  // 手工/陶艺/DIY → leisure/entertainment phases — score candidates, don't just take first
  if (/做|手工|陶艺|DIY|制作|体验|逛|玩|活动|乐园|公园|馆|展览/.test(feedback)) {
    const candidates = phases
      .map((p, i) => ({ i, p }))
      .filter(({ p }) =>
        ['户外活动', '室内活动', '室内竞技', '休闲娱乐'].includes(p.activity_type)
      );

    if (candidates.length === 1) return [candidates[0].i];

    // Score by keyword overlap with phase name/why_selected
    const exclKw2 = extractExclusions(feedback);
    if (exclKw2.length > 0) {
      let bestIdx = candidates[0].i;
      let bestScore = -1;
      for (const { i, p } of candidates) {
        let score = 0;
        const searchText = [p.poi_name, p.why_selected || '', ...(p.tags || []), ...(p.highlights || [])].join(' ');
        for (const kw of exclKw2) {
          if (searchText.includes(kw)) score += 3;
          else {
            for (const ch of kw) {
              if (p.poi_name.includes(ch)) score += 1;
            }
          }
        }
        if (score > bestScore) { bestScore = score; bestIdx = i; }
      }
      if (bestScore > 0) return [bestIdx];
    }

    // Fallback: return the LAST activity phase (most likely the one user wants to change)
    return [candidates[candidates.length - 1].i];
  }

  // 4. Default: affect first non-dining phase
  const firstActivity = phases.findIndex((p) => p.activity_type !== '餐饮');
  if (firstActivity >= 0) return [firstActivity];
  return [0];
}

// Extract meaningful content words from feedback (for matching against POI tags)
function extractKeywords(feedback: string): string[] {
  // Remove common negation/verb prefixes to get the actual target
  const cleaned = feedback.replace(/(?:我)?(?:不想[去做得玩要看]?|不要|别[去做得玩要看]?|换掉|去掉|不喜欢|讨厌)/g, '');
  if (cleaned.length < 2) return cleaned.length === 1 ? [cleaned] : [];
  // Split into 2-char chunks for matching
  const keywords: string[] = [];
  for (let i = 0; i <= cleaned.length - 2; i++) {
    keywords.push(cleaned.substring(i, i + 2));
  }
  return [...new Set(keywords)];
}

function buildPhaseOverride(
  feedback: string,
  phase: PlanPhase,
  intent: any
): AdjustmentOutput['phase_overrides'][string] {
  let excludeTags: string[] = [];
  let includeTags: string[] = [];
  let excludeKeywords: string[] = [];

  // Exclusion detection
  const exclPatterns = extractExclusions(feedback);
  if (exclPatterns.length > 0) {
    excludeKeywords = [...exclPatterns];
    // Map exclusions to tag changes
    for (const excl of exclPatterns) {
      if (/儿童|亲子|乐园|游乐|滑梯|蹦床|小孩|娃/.test(excl)) {
        excludeTags.push('亲子');
        includeTags.push('安静');
      }
      if (/辣/.test(excl)) {
        excludeTags.push('辣', '川菜');
      }
      if (/户外|公园|爬山|徒步/.test(excl)) {
        includeTags.push('室内');
      }
      if (/手工|陶艺|陶然|DIY/.test(excl)) {
        excludeTags.push('手工', 'DIY');
        excludeKeywords.push('手工', '陶艺', 'DIY');
      }
      if (/密室|逃脱|恐怖|吓人/.test(excl)) {
        excludeTags.push('竞技');
        excludeKeywords.push('密室');
      }
      if (/啤酒|喝酒|酒/.test(excl)) {
        excludeTags.push('精酿');
      }
    }
  }

  // Also match against POI name/activity type directly
  if (phase.activity_type === '休闲娱乐' && (/手工|陶艺|DIY|制作/.test(feedback))) {
    excludeKeywords.push('手工', '陶艺', 'DIY', phase.poi_name);
  }
  if (phase.poi_name && feedback.includes(phase.poi_name.substring(0, 2))) {
    if (!excludeKeywords.includes(phase.poi_name)) {
      excludeKeywords.push(phase.poi_name);
    }
  }

  // Replacement preference
  if (/安静|清净|放松/.test(feedback)) {
    includeTags.push('安静', '文艺');
  }
  if (/刺激|好玩|竞技/.test(feedback)) {
    includeTags.push('竞技', '运动');
  }
  if (/出片|拍照|好看/.test(feedback)) {
    includeTags.push('出片');
  }
  if (/近|步行|走|附近/.test(feedback)) {
    excludeKeywords = excludeKeywords; // keep as-is; radius_km handled below
  }
  if (/便宜|省钱|实惠|性价比/.test(feedback)) {
    includeTags.push('性价比');
  }

  // Activity type override
  let activityType: string | null = null;
  if (/室内/.test(feedback)) activityType = '室内活动';
  if (/户外/.test(feedback)) activityType = '户外活动';

  // Radius override
  let radiusKm: number | null = null;
  if (/近|步行|走|附近/.test(feedback)) radiusKm = 3;

  return {
    activity_type: activityType,
    include_tags: [...new Set(includeTags)],
    exclude_tags: [...new Set(excludeTags)],
    exclude_poi_keywords: [...new Set(excludeKeywords)],
    price_level: null,
    radius_km: radiusKm,
  };
}

function extractExclusions(feedback: string): string[] {
  const keywords: string[] = [];
  // Broad exclusion patterns — cover "不想去/不想做/不想玩/不要/换掉/不喜欢/讨厌/别去/不做"
  const patterns = [
    /(?:不想[去做得玩要看]?|不要|换掉|去掉|不喜欢|讨厌|别[去做得玩要看]?|不做|不想要)([^，,。.!！\s]{2,8})/g,
    /太吵了|太远了|太贵了|太难吃|不合适|没意思/g,
  ];
  for (const pat of patterns) {
    let m;
    while ((m = pat.exec(feedback)) !== null) {
      if (m[1]) {
        // Strip leading verb particles to get the core noun
        const core = m[1].replace(/^[去做得玩要看]/, '');
        if (core.length >= 1) keywords.push(core);
      } else if (m[0]) {
        keywords.push(m[0]);
      }
    }
  }
  // Fallback: extract nouns after any negative word
  if (keywords.length === 0) {
    const nm = feedback.match(/(?:不想|不要|别|不想要|不做)(.{2,6})/);
    if (nm) {
      const core = nm[1].replace(/^[去做得玩要看]/, '');
      if (core) keywords.push(core);
    }
  }
  return keywords;
}

function classifyIntent(feedback: string): string {
  if (/不想|不要|换掉|去掉|换一|不喜欢|别去/.test(feedback)) return 'replace_phase';
  if (/再加|再加一个|多加点|还要/.test(feedback)) return 'add_phase';
  if (/不去|删掉|取消|去掉.*阶段/.test(feedback)) return 'remove_phase';
  if (/晚点|早点|推迟|提前|缩短|延长/.test(feedback)) return 'change_time';
  if (/太贵|便宜|省钱|贵了/.test(feedback)) return 'change_budget';
  if (/要有|还需要|能不能.*有/.test(feedback)) return 'add_constraint';
  return 'refine';
}

function buildGlobalOverrides(feedback: string): Record<string, any> {
  const overrides: Record<string, any> = {};
  if (/太贵|便宜|省钱/.test(feedback)) overrides.budget_level = 1;
  if (/可以贵|吃好|好一点/.test(feedback)) overrides.budget_level = 3;
  if (/晚|推迟/.test(feedback)) overrides.start_later_minutes = 30;
  if (/早|提前/.test(feedback)) overrides.start_earlier_minutes = 30;
  return overrides;
}

function buildExplanation(
  feedback: string,
  phases: PlanPhase[],
  affectedIndices: number[],
  overrides: AdjustmentOutput['phase_overrides']
): string {
  const affectedNames = affectedIndices.map((i) => phases[i]?.poi_name).filter(Boolean);
  const keptNames = phases
    .filter((_, i) => !affectedIndices.includes(i))
    .map((p) => p.poi_name);

  let exp = `用户反馈："${feedback}"。`;
  if (affectedNames.length > 0) {
    exp += `调整${affectedNames.join('、')}`;
  }
  if (keptNames.length > 0) {
    exp += `，保持${keptNames.join('、')}不变`;
  }
  exp += '。';
  return exp;
}

export { AdjustmentOutput };
