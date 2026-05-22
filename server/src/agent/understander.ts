import { callLLM, loadPrompt, sanitizeJSON } from './llm';

export async function runUnderstander(rawInput: string): Promise<any> {
  // Always run keyword parser first — deterministic, instant, covers 30+ patterns
  const keywordResult = parseIntentFromKeywords(rawInput);
  // Try LLM enrichment with 1.2s timeout — keyword result is already good enough
  try {
    const enrich = async () => {
      const systemPrompt = loadPrompt('understander');
      const userMessage = [
        '## 用户输入',
        rawInput,
        '## 已提取的结构（关键字解析器结果，请在此基础上补充完善）',
        JSON.stringify(keywordResult, null, 2),
        '## 任务',
        '请基于已提取的结构进行补充完善。你只需要补充关键字解析器可能遗漏的内容：',
        '- 遗漏的角色（personas）',
        '- 遗漏的偏好标签（preference_tags）',
        '- 更精确的饮食偏好（dietary_hints）',
        '- 特殊场合（special_occasion）',
        '如果关键字结果已经足够完整，直接返回原JSON。',
      ].join('\n');

      const enrichedRaw = await callLLM(systemPrompt, userMessage, {
        temperature: 0.2,
        max_tokens: 1024,
        response_format: { type: 'json_object' },
      });
      return JSON.parse(sanitizeJSON(enrichedRaw));
    };

    const enriched = await Promise.race([
      enrich(),
      new Promise<any>((_, reject) => setTimeout(() => reject(new Error('timeout')), 1200)),
    ]);

    // Merge: LLM enriches, but keyword parser result takes priority for structural fields
    return {
      personas: enriched.personas?.length > keywordResult.personas.length
        ? enriched.personas : keywordResult.personas,
      time_window: keywordResult.time_window,
      geo: keywordResult.geo,
      constraints: {
        ...keywordResult.constraints,
        preference_tags: [
          ...new Set([...keywordResult.constraints.preference_tags, ...(enriched.constraints?.preference_tags || [])]),
        ],
        special_occasion: enriched.constraints?.special_occasion || keywordResult.constraints.special_occasion,
      },
      inferred: {
        ...keywordResult.inferred,
        ...(enriched.inferred || {}),
        dietary_hints: [
          ...new Set([...(keywordResult.inferred.dietary_hints || []), ...(enriched.inferred?.dietary_hints || [])]),
        ],
      },
    };
  } catch {
    console.log('[Understander] LLM enrichment skipped, using keyword parser result');
    return keywordResult;
  }
}

// Keyword-based intent parser — no LLM needed
export function parseIntentFromKeywords(input: string): any {
  const personas: any[] = [{ type: '本人', inferred: false }];
  const inferred: any = {
    needs_child_seat: false,
    needs_photo_spots: false,
    needs_rest_breaks: false,
    pace: 'normal',
    dietary_hints: [] as string[],
    pet_friendly: false,
  };
  const tags: string[] = [];
  let specialOccasion: string | null = null;
  let budgetLevel = 2;
  let durationHours = 4;
  let radiusKm = 10;

  // Persona detection
  if (/老婆|妻子|女朋友|另一半|对象/.test(input)) {
    personas.push({ type: '伴侣', inferred: true, traits: ['偏好拍照出片', '偏好环境好'] });
    inferred.needs_photo_spots = true;
    tags.push('出片');
  }
  if (/孩子|宝宝|娃|带娃|小朋友|儿童/.test(input)) {
    const ageMatch = input.match(/(\d+)\s*岁/);
    const childAge = ageMatch ? parseInt(ageMatch[1]) : 5;
    personas.push({ type: '孩子', inferred: true, traits: [`${childAge}岁`, '需要儿童设施', '需要频繁休息'], age: childAge });
    inferred.needs_child_seat = true;
    inferred.needs_rest_breaks = true;
    inferred.pace = 'relaxed';
    inferred.dietary_hints.push('儿童菜单');
    tags.push('亲子');
  }
  if (/爸妈|父母|老人|爸爸|妈妈|长辈/.test(input)) {
    personas.push({ type: '长辈', inferred: true, traits: ['走路别太多', '口味清淡', '需要座位休息'] });
    inferred.pace = 'relaxed';
    inferred.dietary_hints.push('清淡');
    tags.push('长辈友好');
  }
  if (/兄弟|哥们|朋友|闺蜜|聚会|聚一|聚下/.test(input)) {
    const countMatch = input.match(/(\d+)\s*个/);
    const count = countMatch ? parseInt(countMatch[1]) : 4;
    // Replace generic friend persona detection
    const existingFriend = personas.findIndex(p => p.type === '朋友们');
    if (existingFriend >= 0) {
      personas[existingFriend] = { type: '朋友们', inferred: true, traits: ['聚会', '喜欢热闹'], count };
    } else if (!/老婆|妻子|孩子|宝宝|爸妈|父母/.test(input)) {
      personas.push({ type: '朋友们', inferred: true, traits: ['聚会', '喜欢热闹'], count });
    }
    tags.push('聚会');
    if (!tags.includes('性价比')) tags.push('性价比');
  }
  if (/纪念日|周年|生日/.test(input)) {
    specialOccasion = input.match(/纪念日|周年|生日/)?.[0] || null;
    tags.push('仪式感');
  }
  if (/宠物|狗|猫|毛孩子/.test(input)) {
    inferred.pet_friendly = true;
    tags.push('宠物友好');
  }
  if (/减肥|轻食|沙拉|健康/.test(input)) {
    inferred.dietary_hints.push('轻食');
    tags.push('健康饮食');
  }

  // Time detection
  const timeMatch = input.match(/(\d+)[\-~至到]\s*(\d+)\s*(小时|个?小?时)/);
  if (timeMatch) {
    durationHours = parseInt(timeMatch[2]) - parseInt(timeMatch[1]);
  } else {
    const singleMatch = input.match(/(\d+)\s*(小时|个?小?时|h)/);
    if (singleMatch) durationHours = parseInt(singleMatch[1]);
  }

  // Budget detection
  if (/便宜|省钱|别太贵|平价|性价比|人均/.test(input)) budgetLevel = 1;
  if (/贵|好一点|高档|奢华|不差钱/.test(input)) budgetLevel = 3;

  // Radius detection
  if (/附近|周边|就近|离家近|别太远/.test(input)) radiusKm = 8;
  if (/远一点|全城|不限距离/.test(input)) radiusKm = 20;

  // Activity preference
  if (/户外|公园|爬山|骑行|跑步/.test(input)) { tags.push('户外'); }
  if (/室内|密室|桌游|KTV|唱歌/.test(input)) { tags.push('室内'); }
  if (/出片|拍照|打卡|网红/.test(input)) { tags.push('出片'); }
  if (/竞技|运动|比赛|射箭|攀岩/.test(input)) { tags.push('竞技'); }
  if (/安静|文艺|展览|美术馆|博物馆/.test(input)) { tags.push('文艺'); }
  if (/喝酒|啤酒|精酿|酒吧/.test(input)) { inferred.dietary_hints.push('啤酒'); tags.push('精酿'); }

  // Date detection
  let targetDate = new Date().toISOString().split('T')[0];
  if (/明天/.test(input)) {
    const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
    targetDate = tomorrow.toISOString().split('T')[0];
  }
  if (/周六|星期六/.test(input)) {
    const now = new Date(); const dayOfWeek = now.getDay();
    const daysUntilSat = dayOfWeek === 6 ? 0 : 6 - dayOfWeek;
    const sat = new Date(); sat.setDate(sat.getDate() + daysUntilSat);
    targetDate = sat.toISOString().split('T')[0];
  }
  if (/周日|星期天|星期七/.test(input)) {
    const now = new Date(); const dayOfWeek = now.getDay();
    const daysUntilSun = dayOfWeek === 0 ? 0 : 7 - dayOfWeek;
    const sun = new Date(); sun.setDate(sun.getDate() + daysUntilSun);
    targetDate = sun.toISOString().split('T')[0];
  }

  // Time of day
  let startAfter = '14:00';
  if (/早上|上午/.test(input)) startAfter = '09:00';
  if (/中午/.test(input)) startAfter = '12:00';
  if (/下午/.test(input)) startAfter = '14:00';
  if (/晚上|傍晚/.test(input)) startAfter = '18:00';

  return {
    personas,
    time_window: { target_date: targetDate, start_after: startAfter, duration_hours: durationHours, flexibility: 'flexible' },
    geo: { radius_km: radiusKm, note: radiusKm <= 10 ? '离家近' : '不限距离' },
    constraints: { budget_level: budgetLevel, preference_tags: [...new Set(tags)], explicit_exclusions: [], special_occasion: specialOccasion },
    inferred,
  };
}

// Deterministic version for demo mode
export function runUnderstanderDemo(scenario: 'family' | 'friends'): any {
  if (scenario === 'family') {
    return {
      personas: [
        { type: '本人', inferred: false },
        { type: '妻子', inferred: true, traits: ['偏好拍照出片', '偏好环境好'] },
        { type: '孩子', inferred: true, traits: ['5岁', '需要儿童设施', '需要频繁休息'], age: 5 },
      ],
      time_window: { target_date: '2026-05-23', start_after: '14:00', duration_hours: 5, flexibility: 'flexible' },
      geo: { radius_km: 10, note: '离家近' },
      constraints: { budget_level: 2, preference_tags: ['亲子', '户外', '出片'], explicit_exclusions: [], special_occasion: null },
      inferred: { needs_child_seat: true, needs_photo_spots: true, needs_rest_breaks: true, pace: 'relaxed' as const, dietary_hints: ['儿童菜单'], pet_friendly: false },
    };
  }
  return {
    personas: [
      { type: '本人', inferred: false },
      { type: '朋友们', inferred: true, traits: ['兄弟聚会', '喜欢竞技', '预算敏感'], count: 4 },
    ],
    time_window: { target_date: '2026-05-23', start_after: '14:00', duration_hours: 4, flexibility: 'flexible' },
    geo: { radius_km: 8, note: '方便集合' },
    constraints: { budget_level: 1, preference_tags: ['聚会', '竞技', '室内', '精酿'], explicit_exclusions: [], special_occasion: null },
    inferred: { needs_child_seat: false, needs_photo_spots: false, needs_rest_breaks: false, pace: 'normal' as const, dietary_hints: ['啤酒', '烧烤'], pet_friendly: false },
  };
}
