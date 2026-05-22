import { callLLM, loadPrompt, sanitizeJSON } from './llm';
import { executeTool } from '../tools/registry';
import { broadcast } from './sse';

interface PlanIntent {
  personas: any[];
  time_window: { target_date: string; start_after: string; duration_hours: number };
  geo: { radius_km: number; note: string };
  constraints: { budget_level: number; preference_tags: string[]; explicit_exclusions?: string[]; special_occasion?: string };
  inferred: { pace: string; dietary_hints: string[]; [key: string]: any };
}

export async function runPlanner(
  intent: PlanIntent,
  sessionId: string,
  geoLocation?: { lat: number; lng: number },
  adjustment?: string,
  previousPlan?: any
): Promise<any> {
  const center = geoLocation || { lat: 39.93, lng: 116.47 };
  const radius = intent.geo.radius_km || 10;
  const exclusions = intent.constraints.explicit_exclusions || [];
  const date = intent.time_window.target_date;
  const partySize = intent.personas.length;
  const adjustmentCtx = (intent as any)._adjustment;

  // Collect original POI IDs from previous plan for exclusion during adjustment
  const getOriginalPoiId = (phaseIndex: number): string | null => {
    if (!previousPlan) return null;
    const prevVariant = previousPlan.alternatives?.[previousPlan.recommended_index || 0];
    return prevVariant?.phases?.[phaseIndex]?.poi_id || null;
  };

  // Step 1: Weather
  broadcast(sessionId, 'step_change', { from: 2, to: 3, label: '正在查询天气...' });
  const weather = executeTool('get_weather', { location: center, date });
  broadcast(sessionId, 'weather_result', weather);

  // Step 2: Dynamically build phase plan based on intent
  const phasePlan = buildPhasePlan(intent, weather, adjustment, previousPlan);

  // Collect candidates per phase for multi-variant generation
  const phaseCandidates: Array<{
    plan: any;
    phaseNum: number;
    results: any[];
    avail: any;
    travelTime: number;
    currentTime: string;
    phaseTime: string;
  }> = [];

  let prevLocation = center;
  let currentTime = intent.time_window.start_after;

  for (let i = 0; i < phasePlan.length; i++) {
    const plan = phasePlan[i];
    const phaseNum = i + 1;

    // If this phase should be kept from previous plan (adjustment mode)
    if (plan.keep_from_previous && previousPlan && plan.keep_index != null) {
      const prevPhase = getPreviousPhase(previousPlan, plan.keep_index);
      if (prevPhase) {
        phaseCandidates.push({
          plan,
          phaseNum,
          results: [{ ...prevPhase, _kept: true }],
          avail: { results: [{ poi_id: prevPhase.poi_id, status: 'available' }] },
          travelTime: prevPhase.travel_from_previous || 0,
          currentTime,
          phaseTime: prevPhase.time_slot?.split('-')[0] || currentTime,
        });
        prevLocation = { lat: prevPhase.location?.lat || prevLocation.lat, lng: prevPhase.location?.lng || prevLocation.lng };
        currentTime = prevPhase.time_slot?.split('-')[1] || addHours(currentTime, plan.duration_hours);
        broadcast(sessionId, 'phase_decided', { phase: phaseNum, selected_poi: prevPhase, reason: '保持不变' });
        continue;
      }
    }

    broadcast(sessionId, 'search_start', { phase: phaseNum, category: plan.label });

    // Apply adjustment overrides for this phase
    let searchTags = plan.tags;
    let searchCategory = plan.categories;
    let searchRadius = plan.radius_km || radius;

    // Exclude the ORIGINAL POI from re-selection when adjusting this phase
    const forceExcludeIds: string[] = [];
    if (adjustmentCtx?.phase_overrides?.[String(i)]) {
      const ov = adjustmentCtx.phase_overrides[String(i)];
      if (ov.include_tags) searchTags = [...new Set([...searchTags, ...ov.include_tags])];
      if (ov.exclude_tags) searchTags = searchTags.filter((t: string) => !ov.exclude_tags.includes(t));
      if (ov.exclude_poi_keywords) {
        ov.exclude_poi_keywords.forEach((kw: string) => {
          if (!exclusions.includes(kw)) (exclusions as string[]).push(kw);
        });
      }
      if (ov.radius_km) searchRadius = ov.radius_km;
      // Force-exclude the original POI for this phase so it can't be re-picked
      const origId = getOriginalPoiId(i);
      if (origId) forceExcludeIds.push(origId);
    }

    const freshExcludes = [...new Set([...forceExcludeIds])];
    const results = await executeTool('search_pois', {
      category: searchCategory,
      tags: searchTags,
      center: prevLocation,
      radius_km: searchRadius,
      limit: 5,
      exclude_ids: freshExcludes,
      exclude_keywords: exclusions.length > 0 ? exclusions : undefined,
      price_level: i === 1 ? (intent.constraints.budget_level === 1 ? [1, 2] : intent.constraints.budget_level === 3 ? [2, 3] : undefined) : undefined,
      min_rating: plan.min_rating || undefined,
    });

    broadcast(sessionId, 'search_result', { phase: phaseNum, pois: results.pois.slice(0, 3) });

    const topIds = results.pois.slice(0, 3).map((p: any) => p.id);
    const phaseTime = `${date}T${currentTime}:00+08:00`;
    const avail = executeTool('check_availability', { poi_ids: topIds, datetime: phaseTime, party_size: partySize });
    broadcast(sessionId, 'availability_result', { phase: phaseNum, results: avail.results });

    const best = results.pois[0];
    if (!best) {
      // No results — push empty candidate
      phaseCandidates.push({ plan, phaseNum, results: [], avail, travelTime: 0, currentTime, phaseTime });
      continue;
    }

    let travelTime = 0;
    if (i > 0) {
      const route = executeTool('estimate_route', { origin: prevLocation, destination: best.location, mode: i === 1 ? 'driving' : 'walking' });
      travelTime = route.duration_minutes;
      broadcast(sessionId, 'route_calculated', { from: phaseCandidates[i - 1]?.results[0]?.name || '出发地', to: best.name, duration: travelTime });
    }

    phaseCandidates.push({ plan, phaseNum, results: results.pois, avail, travelTime, currentTime, phaseTime });

    // Advance location/time using top pick for consistent path
    prevLocation = best.location;
    currentTime = addHours(currentTime, plan.duration_hours);

    const ragScore = (best as any)._rag_scores;
    broadcast(sessionId, 'phase_decided', {
      phase: phaseNum,
      selected_poi: best,
      reason: `${best.highlights[0]}，评分${best.rating}`,
      rag_total: ragScore?.total || null,
      rag_semantic: ragScore?.semantic || null,
      rag_tag: ragScore?.tag || null,
      rag_geo: ragScore?.geo || null,
    });
  }

  // Build variants from candidates
  const allVariants = buildVariants(phaseCandidates, intent, weather, sessionId);

  // Build plan result
  // Build plan result
  const primary = allVariants[0];
  const plan = {
    title: `${intent.time_window.target_date}下午${intent.personas.map((p: any) => p.type).join('、')}${primary.phases[0]?.poi_name || ''}半日游`,
    alternatives: allVariants,
    recommended_index: 0,
    weather,
  };

  broadcast(sessionId, 'plan_ready', plan);
  return plan;
}

function buildVariants(
  phaseCandidates: Array<{ plan: any; phaseNum: number; results: any[]; avail: any; travelTime: number; currentTime: string; phaseTime: string }>,
  intent: PlanIntent,
  weather: any,
  sessionId: string
): any[] {
  const partySize = intent.personas.length;
  const strategies = [
    { id: 'variant-1', label: '最佳推荐', pick: (results: any[]) => results[0] },
    { id: 'variant-2', label: '更实惠', pick: (results: any[]) => [...results].sort((a, b) => (a.price_per_person || 0) - (b.price_per_person || 0))[0] },
    { id: 'variant-3', label: '更网红', pick: (results: any[]) => [...results].sort((a, b) => (b.rating || 0) - (a.rating || 0))[0] },
  ];

  const variants: any[] = [];
  const seenHashes = new Set<string>();

  for (const strategy of strategies) {
    const phases: any[] = [];
    let prevLoc = { lat: 39.93, lng: 116.47 };
    let curTime = intent.time_window.start_after;
    let totalTravel = 0;

    for (let i = 0; i < phaseCandidates.length; i++) {
      const pc = phaseCandidates[i];
      if (pc.results.length === 0) continue;

      const picked = strategy.pick(pc.results);
      if (!picked) continue;

      const travelTime = i > 0 ? pc.travelTime : 0;
      totalTravel += travelTime;

      const phaseEnd = addHours(curTime, pc.plan.duration_hours);
      const isKept = (picked as any)._kept;

      // Normalize: kept phases use poi_name/poi_id, search results use name/id
      const poiId = picked.id || picked.poi_id;
      const poiName = picked.name || picked.poi_name;
      const poiLocation = picked.location || null;
      const poiDuration = picked.avg_duration_minutes || picked.duration_minutes || pc.plan.duration_hours * 60;
      const poiReservation = picked.booking_supported ?? picked.reservation_needed ?? false;
      const poiPrice = picked.price_per_person || 0;
      const poiMeituanUrl = picked.meituan_url || `https://meituan.com/poi/${poiId}`;
      const poiTags = picked.tags || [];
      const poiHighlights = picked.highlights || [];

      phases.push({
        order: pc.phaseNum,
        time_slot: isKept ? (picked.time_slot || `${curTime}-${phaseEnd}`) : `${curTime}-${phaseEnd}`,
        activity_type: pc.plan.activity_type,
        poi_id: poiId,
        poi_name: poiName,
        location: poiLocation,
        duration_minutes: poiDuration,
        travel_from_previous: travelTime,
        reservation_needed: poiReservation,
        price_per_person: poiPrice,
        meituan_url: poiMeituanUrl,
        tags: poiTags,
        highlights: poiHighlights,
        why_selected: isKept
          ? (picked.why_selected || '保持不变')
          : `${picked.highlights?.[0] || ''}，评分${picked.rating}，${i > 0 ? `距上站${travelTime}分钟` : `距您${picked.distance_km || '约3'}km`}`,
      });

      curTime = phaseEnd;
      prevLoc = picked.location || prevLoc;
    }

    if (phases.length === 0) continue;

    const cost = estimateTotalCost(phases, partySize);
    const totalActivity = phases.reduce((s: number, p: any) => s + p.duration_minutes, 0);

    // Deduplicate: skip variants with same POI sequence
    const hash = phases.map((p) => p.poi_id).join('|');
    if (seenHashes.has(hash)) continue;
    seenHashes.add(hash);

    variants.push({
      id: strategy.id,
      label: strategy.label,
      phases,
      total_cost: cost,
      total_duration_minutes: totalActivity + totalTravel,
      total_travel_minutes: totalTravel,
      risk_flags: weather.outdoor_suitable ? [] : [{ level: 'info', message: '天气原因已切换室内方案', mitigation: '已自动调整' }],
    });
  }

  // Ensure at least 1 variant
  if (variants.length === 0) {
    variants.push({
      id: 'variant-1',
      label: '最佳推荐',
      phases: [],
      total_cost: { tickets: 0, dining: 0, delivery: 0, total: 0 },
      total_duration_minutes: 0,
      total_travel_minutes: 0,
      risk_flags: [],
    });
  }

  return variants;
}

// Deterministic demo version
export async function runPlannerDemo(scenario: 'family' | 'friends', sessionId: string): Promise<any> {
  // Simulate delays for SSE events
  const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

  broadcast(sessionId, 'step_change', { from: 2, to: 3, label: '正在查询天气...' });
  await delay(500);

  const weather = scenario === 'friends'
    ? { temperature: { min: 18, max: 24 }, condition: 'rainy', precipitation_probability: 70, outdoor_suitable: false, summary: '周六小雨，建议室内活动', hourly: [] }
    : { temperature: { min: 22, max: 28 }, condition: 'sunny', precipitation_probability: 5, outdoor_suitable: true, summary: '天气晴好，适合户外', hourly: [] };
  broadcast(sessionId, 'weather_result', weather);
  await delay(300);

  if (scenario === 'family') {
    return runFamilyDemoPlan(sessionId, weather, delay);
  }
  return runFriendsDemoPlan(sessionId, weather, delay);
}

async function runFamilyDemoPlan(sessionId: string, weather: any, delay: (ms: number) => Promise<unknown>): Promise<any> {
  broadcast(sessionId, 'search_start', { phase: 1, category: '户外活动' });
  await delay(1000);

  broadcast(sessionId, 'search_result', {
    phase: 1,
    pois: [
      { id: 'park-001', name: '朝阳公园', distance_km: 3.2, rating: 4.5, price_level: 1, price_per_person: 0, highlights: ['免费入园', '有儿童游乐区', '湖边可划船'] },
      { id: 'park-003', name: '蓝色港湾儿童乐园', distance_km: 4.1, rating: 4.4, price_level: 2, price_per_person: 128, highlights: ['超大滑梯组合', '蹦床区'] },
      { id: 'park-002', name: '奥林匹克森林公园', distance_km: 7.8, rating: 4.7, price_level: 1, price_per_person: 0, highlights: ['南园湿地观鸟', '5公里跑道'] },
    ],
  });
  await delay(500);

  broadcast(sessionId, 'availability_result', {
    phase: 1,
    results: [
      { poi_id: 'park-001', status: 'available', detail: '开放，无需预约' },
      { poi_id: 'park-003', status: 'limited', detail: '剩余12张票' },
    ],
  });
  await delay(400);

  broadcast(sessionId, 'phase_decided', { phase: 1, selected_poi: { id: 'park-001', name: '朝阳公园' }, reason: '离家最近的大型免费公园，有儿童游乐区，适合亲子户外', rag_total: 0.89, rag_semantic: 0.87, rag_tag: 0.75, rag_geo: 0.94 });
  await delay(600);

  broadcast(sessionId, 'search_start', { phase: 2, category: '餐饮' });
  await delay(800);

  broadcast(sessionId, 'search_result', {
    phase: 2,
    pois: [
      { id: 'rest-001', name: '西贝莜面村', distance_km: 1.2, rating: 4.5, price_level: 2, price_per_person: 85, highlights: ['儿童套餐有玩具', '开放式厨房'] },
      { id: 'rest-002', name: '云海肴', distance_km: 0.8, rating: 4.4, price_level: 2, price_per_person: 90, highlights: ['窗边景观位', '菌菇火锅招牌'] },
    ],
  });
  await delay(300);

  broadcast(sessionId, 'availability_result', {
    phase: 2,
    results: [
      { poi_id: 'rest-001', status: 'full', detail: '16:00时段已满座', wait_time_minutes: 25 },
      { poi_id: 'rest-002', status: 'available', detail: '可预订16:00，有景观位' },
    ],
  });
  await delay(400);

  // Key WOW moment: 西贝 full → auto switch to 云海肴
  broadcast(sessionId, 'fallback_triggered', {
    original: '西贝莜面村',
    reason: '16:00时段已满座',
    replacement: '云海肴',
    why: '距离最近，评分相同4.4，有儿童套餐，步行仅6分钟',
  });
  await delay(300);

  broadcast(sessionId, 'route_calculated', { from: '朝阳公园', to: '云海肴', duration_minutes: 8 });
  broadcast(sessionId, 'phase_decided', { phase: 2, selected_poi: { id: 'rest-002', name: '云海肴' }, reason: '西贝满座，自动替换为云海肴——评分相同4.4，有儿童套餐，步行仅8分钟', rag_total: 0.82, rag_semantic: 0.78, rag_tag: 0.60, rag_geo: 0.91 });
  await delay(400);

  // Surprise discovery
  broadcast(sessionId, 'surprise_found', {
    message: '顺便发现云海肴隔壁有一家评分4.8的手工冰淇淋店🍦，饭后可以带孩子去',
    poi: { id: 'rest-020', name: 'Venchi意大利冰淇淋', rating: 4.8, distance_km: 0.1 },
  });
  await delay(400);

  broadcast(sessionId, 'search_start', { phase: 3, category: '补充活动' });
  await delay(600);

  broadcast(sessionId, 'search_result', {
    phase: 3,
    pois: [
      { id: 'ent-002', name: '陶然手工坊', distance_km: 0.4, rating: 4.4, price_level: 2, price_per_person: 128, highlights: ['陶艺拉坯体验', '亲子友好'] },
      { id: 'park-003', name: '蓝色港湾儿童乐园', distance_km: 0.6, rating: 4.4, price_level: 2, price_per_person: 128, highlights: ['超大滑梯组合'] },
    ],
  });
  await delay(400);

  broadcast(sessionId, 'route_calculated', { from: '云海肴', to: '陶然手工坊', duration_minutes: 5 });
  broadcast(sessionId, 'phase_decided', { phase: 3, selected_poi: { id: 'ent-002', name: '陶然手工坊' }, reason: '亲子手工体验，步行仅5分钟，成品可带走', rag_total: 0.85, rag_semantic: 0.91, rag_tag: 0.67, rag_geo: 0.88 });
  await delay(500);

  const plan = {
    title: '周六下午一家三口朝阳公园半日游',
    alternatives: [
      {
        id: 'variant-1',
        label: '最佳推荐',
        phases: [
          { order: 1, time_slot: '14:00-16:00', activity_type: '户外活动', poi_id: 'park-001', poi_name: '朝阳公园', location: { lat: 39.9336, lng: 116.4756 }, duration_minutes: 120, travel_from_previous: 0, reservation_needed: false, price_per_person: 0, meituan_url: 'https://meituan.com/poi/park-001', why_selected: '离家最近的大型免费公园，有儿童游乐区，适合亲子户外' },
          { order: 2, time_slot: '16:00-17:00', activity_type: '餐饮', poi_id: 'rest-002', poi_name: '云海肴', location: { lat: 39.9356, lng: 116.4786 }, duration_minutes: 60, travel_from_previous: 8, reservation_needed: true, price_per_person: 90, meituan_url: 'https://meituan.com/poi/rest-002', why_selected: '西贝满座→自动替换。评分4.4，有儿童套餐，步行8分钟' },
          { order: 3, time_slot: '17:00-18:30', activity_type: '休闲娱乐', poi_id: 'ent-002', poi_name: '陶然手工坊', location: { lat: 39.9376, lng: 116.4806 }, duration_minutes: 90, travel_from_previous: 5, reservation_needed: true, price_per_person: 128, meituan_url: 'https://meituan.com/poi/ent-002', why_selected: '亲子手工体验，步行5分钟，成品可带走' },
        ],
        total_cost: { tickets: 384, dining: 270, delivery: 0, total: 654 },
        total_duration_minutes: 283,
        total_travel_minutes: 13,
        risk_flags: [],
      },
      {
        id: 'variant-2',
        label: '更实惠',
        phases: [
          { order: 1, time_slot: '14:00-16:00', activity_type: '户外活动', poi_id: 'park-001', poi_name: '朝阳公园', location: { lat: 39.9336, lng: 116.4756 }, duration_minutes: 120, travel_from_previous: 0, reservation_needed: false, price_per_person: 0, meituan_url: 'https://meituan.com/poi/park-001', why_selected: '免费入园，有儿童游乐区，零消费户外' },
          { order: 2, time_slot: '16:00-17:00', activity_type: '餐饮', poi_id: 'rest-005', poi_name: '大跃啤酒', location: { lat: 39.9376, lng: 116.4806 }, duration_minutes: 60, travel_from_previous: 8, reservation_needed: true, price_per_person: 60, meituan_url: 'https://meituan.com/poi/rest-005', why_selected: '人均60性价比之选，美式烧烤+精酿' },
          { order: 3, time_slot: '17:00-18:30', activity_type: '休闲娱乐', poi_id: 'park-001', poi_name: '朝阳公园（继续游览）', location: { lat: 39.9336, lng: 116.4756 }, duration_minutes: 90, travel_from_previous: 5, reservation_needed: false, price_per_person: 0, meituan_url: 'https://meituan.com/poi/park-001', why_selected: '免费继续逛公园，湖边划船看日落' },
        ],
        total_cost: { tickets: 0, dining: 180, delivery: 0, total: 180 },
        total_duration_minutes: 283,
        total_travel_minutes: 13,
        risk_flags: [],
      },
      {
        id: 'variant-3',
        label: '更网红',
        phases: [
          { order: 1, time_slot: '14:00-16:00', activity_type: '户外活动', poi_id: 'park-003', poi_name: '蓝色港湾儿童乐园', location: { lat: 39.9428, lng: 116.4758 }, duration_minutes: 120, travel_from_previous: 0, reservation_needed: true, price_per_person: 128, meituan_url: 'https://meituan.com/poi/park-003', why_selected: '超大滑梯+蹦床，小红书爆款遛娃地，拍照超出片' },
          { order: 2, time_slot: '16:00-17:00', activity_type: '餐饮', poi_id: 'rest-001', poi_name: '西贝莜面村', location: { lat: 39.9400, lng: 116.4780 }, duration_minutes: 60, travel_from_previous: 5, reservation_needed: true, price_per_person: 85, meituan_url: 'https://meituan.com/poi/rest-001', why_selected: '儿童套餐送玩具，开放式厨房表演，网红亲子餐厅' },
          { order: 3, time_slot: '17:00-18:30', activity_type: '休闲娱乐', poi_id: 'ent-002', poi_name: '陶然手工坊', location: { lat: 39.9376, lng: 116.4806 }, duration_minutes: 90, travel_from_previous: 5, reservation_needed: true, price_per_person: 128, meituan_url: 'https://meituan.com/poi/ent-002', why_selected: '小红书爆款手工坊，陶艺体验，成品可带走当纪念' },
        ],
        total_cost: { tickets: 768, dining: 255, delivery: 0, total: 1023 },
        total_duration_minutes: 280,
        total_travel_minutes: 10,
        risk_flags: [],
      },
    ],
    recommended_index: 0,
    weather,
  };

  broadcast(sessionId, 'plan_ready', plan);
  return plan;
}

async function runFriendsDemoPlan(sessionId: string, weather: any, delay: (ms: number) => Promise<unknown>): Promise<any> {
  broadcast(sessionId, 'search_start', { phase: 1, category: '室内活动（因雨切换）' });
  await delay(800);

  broadcast(sessionId, 'weather_alert', { message: '检测到降雨→自动切换室内方案' });
  await delay(500);

  broadcast(sessionId, 'search_result', {
    phase: 1,
    pois: [
      { id: 'ent-001', name: '密室逃脱·X先生', distance_km: 2.1, rating: 4.5, price_level: 2, price_per_person: 168, highlights: ['4人起订完美人数', '沉浸式剧情', '60分钟一个主题'] },
      { id: 'ent-004', name: '射箭馆·弓夫', distance_km: 1.8, rating: 4.5, price_level: 2, price_per_person: 120, highlights: ['专业教练指导', '计分系统有比赛感'] },
      { id: 'ent-005', name: 'VR沉浸式体验馆', distance_km: 3.0, rating: 4.2, price_level: 2, price_per_person: 98, highlights: ['多人联机对战', '30+游戏可选'] },
    ],
  });

  await delay(500);

  broadcast(sessionId, 'availability_result', {
    phase: 1,
    results: [
      { poi_id: 'ent-001', status: 'available', detail: '14:00-16:00场次可预订' },
      { poi_id: 'ent-004', status: 'available', detail: '随时可去' },
    ],
  });
  await delay(400);

  broadcast(sessionId, 'phase_decided', { phase: 1, selected_poi: { id: 'ent-001', name: '密室逃脱·X先生' }, reason: '4人刚好一队，沉浸式剧情，评分4.5', rag_total: 0.86, rag_semantic: 0.83, rag_tag: 0.80, rag_geo: 0.83 });
  await delay(400);

  // Surprise discovery
  broadcast(sessionId, 'surprise_found', {
    message: '发现密室逃脱附近新开了一家潮玩集合店🛍️，等位时可以逛',
    poi: { id: 'shop-003', name: 'TOP TOY潮玩集合店', rating: 4.6, distance_km: 0.2 },
  });
  await delay(400);

  broadcast(sessionId, 'search_start', { phase: 2, category: '餐饮' });
  await delay(600);

  broadcast(sessionId, 'search_result', {
    phase: 2,
    pois: [
      { id: 'rest-012', name: '京A精酿啤酒', distance_km: 0.3, rating: 4.4, price_level: 2, price_per_person: 90, highlights: ['自酿获奖精酿', '芝士汉堡招牌', '户外大院子'] },
      { id: 'rest-005', name: '大跃啤酒', distance_km: 0.5, rating: 4.5, price_level: 2, price_per_person: 60, highlights: ['自酿精酿12款', '美式烧烤'] },
    ],
  });
  await delay(300);

  broadcast(sessionId, 'route_calculated', { from: '密室逃脱·X先生', to: '京A精酿啤酒', duration_minutes: 3 });
  broadcast(sessionId, 'phase_decided', { phase: 2, selected_poi: { id: 'rest-012', name: '京A精酿啤酒' }, reason: '步行3分钟，自酿精酿+芝士汉堡，人均90性价比高', rag_total: 0.84, rag_semantic: 0.79, rag_tag: 0.60, rag_geo: 0.96 });
  await delay(500);

  const plan = {
    title: '周六下午兄弟聚会·雨中室内版',
    alternatives: [
      {
        id: 'variant-1',
        label: '最佳推荐',
        phases: [
          { order: 1, time_slot: '14:00-16:00', activity_type: '室内竞技', poi_id: 'ent-001', poi_name: '密室逃脱·X先生', location: { lat: 39.9300, lng: 116.4600 }, duration_minutes: 120, travel_from_previous: 0, reservation_needed: true, price_per_person: 168, meituan_url: 'https://meituan.com/poi/ent-001', why_selected: '4人刚好一队，沉浸式剧情，评分4.5' },
          { order: 2, time_slot: '16:00-18:00', activity_type: '餐饮', poi_id: 'rest-012', poi_name: '京A精酿啤酒', location: { lat: 39.9315, lng: 116.4615 }, duration_minutes: 120, travel_from_previous: 3, reservation_needed: false, price_per_person: 90, meituan_url: 'https://meituan.com/poi/rest-012', why_selected: '步行3分钟，获奖精酿+汉堡，人均90' },
        ],
        total_cost: { tickets: 672, dining: 360, delivery: 0, total: 1032 },
        total_duration_minutes: 243,
        total_travel_minutes: 3,
        risk_flags: [{ level: 'info', message: '因降雨自动切换室内方案', mitigation: '密室逃脱+精酿啤酒，全程室内' }],
      },
      {
        id: 'variant-2',
        label: '更实惠',
        phases: [
          { order: 1, time_slot: '14:00-16:00', activity_type: '室内竞技', poi_id: 'ent-005', poi_name: 'VR沉浸式体验馆', location: { lat: 39.9320, lng: 116.4650 }, duration_minutes: 120, travel_from_previous: 0, reservation_needed: true, price_per_person: 98, meituan_url: 'https://meituan.com/poi/ent-005', why_selected: '人均98，4人联机对战，30+游戏可选' },
          { order: 2, time_slot: '16:00-18:00', activity_type: '餐饮', poi_id: 'rest-005', poi_name: '大跃啤酒', location: { lat: 39.9340, lng: 116.4670 }, duration_minutes: 120, travel_from_previous: 5, reservation_needed: false, price_per_person: 60, meituan_url: 'https://meituan.com/poi/rest-005', why_selected: '人均60，自酿精酿12款，美式烧烤吃到爽' },
        ],
        total_cost: { tickets: 392, dining: 240, delivery: 0, total: 632 },
        total_duration_minutes: 245,
        total_travel_minutes: 5,
        risk_flags: [{ level: 'info', message: '因降雨自动切换室内方案', mitigation: 'VR+精酿啤酒，全程室内' }],
      },
      {
        id: 'variant-3',
        label: '更网红',
        phases: [
          { order: 1, time_slot: '14:00-16:00', activity_type: '室内竞技', poi_id: 'ent-004', poi_name: '射箭馆·弓夫', location: { lat: 39.9280, lng: 116.4580 }, duration_minutes: 120, travel_from_previous: 0, reservation_needed: true, price_per_person: 120, meituan_url: 'https://meituan.com/poi/ent-004', why_selected: '专业教练指导，计分系统比赛感拉满，评分4.5' },
          { order: 2, time_slot: '16:00-18:00', activity_type: '餐饮', poi_id: 'rest-012', poi_name: '京A精酿啤酒', location: { lat: 39.9315, lng: 116.4615 }, duration_minutes: 120, travel_from_previous: 4, reservation_needed: false, price_per_person: 90, meituan_url: 'https://meituan.com/poi/rest-012', why_selected: '北京精酿天花板，户外大院子，芝士汉堡招牌' },
        ],
        total_cost: { tickets: 480, dining: 360, delivery: 0, total: 840 },
        total_duration_minutes: 244,
        total_travel_minutes: 4,
        risk_flags: [{ level: 'info', message: '因降雨自动切换室内方案', mitigation: '射箭+精酿啤酒，全程室内' }],
      },
    ],
    recommended_index: 0,
    weather,
  };

  broadcast(sessionId, 'plan_ready', plan);
  return plan;
}

function addHours(timeStr: string, hours: number): string {
  const [h, m] = timeStr.split(':').map(Number);
  return `${String(h + hours).padStart(2, '0')}:${String(m || 0).padStart(2, '0')}`;
}

function estimateTotalCost(phases: any[], partySize: number): { tickets: number; dining: number; delivery: number; total: number } {
  let tickets = 0, dining = 0;
  for (const p of phases) {
    if (p.activity_type === '户外活动' || p.activity_type === '休闲娱乐' || p.activity_type === '室内活动' || p.activity_type === '室内竞技') {
      tickets += (p.price_per_person || 80) * partySize;
    } else if (p.activity_type === '餐饮') {
      dining += (p.price_per_person || 85) * partySize;
    }
  }
  return { tickets, dining, delivery: 0, total: tickets + dining };
}

// Dynamic phase plan builder — replaces hardcoded 3-phase mapping
function buildPhasePlan(
  intent: PlanIntent,
  weather: any,
  adjustment?: string,
  previousPlan?: any
): Array<{
  label: string;
  activity_type: string;
  categories: string[];
  tags: string[];
  duration_hours: number;
  radius_km: number;
  min_rating?: number;
  keep_from_previous?: boolean;
  keep_index?: number;
}> {
  const userTags = intent.constraints.preference_tags;
  const duration = intent.time_window.duration_hours;
  const adjustmentCtx = (intent as any)._adjustment;
  const outdoorOk = weather.outdoor_suitable;

  // Determine phase count from duration
  const phaseCount = duration <= 2 ? 1 : duration <= 4 ? 2 : 3;

  // Determine phase types based on tags
  const isFamily = userTags.includes('亲子');
  const isRomantic = userTags.includes('约会') || userTags.includes('仪式感') || !!intent.constraints.special_occasion;
  const isParty = userTags.includes('聚会') || userTags.includes('竞技');
  const isActive = userTags.includes('运动') || userTags.includes('户外');
  const isCultural = userTags.includes('文艺') || userTags.includes('历史文化');
  const hasSpecialOccasion = !!intent.constraints.special_occasion;

  // Blend derived tags with user preference tags so user preferences are never lost
  const activityTags = [...new Set([
    ...(outdoorOk ? ['户外'] : ['室内']),
    ...(isFamily ? ['亲子'] : []),
    ...(isRomantic ? ['出片', '约会'] : []),
    ...(isParty ? ['竞技', '聚会'] : []),
    ...(isActive ? ['运动'] : []),
    ...(isCultural ? ['文艺'] : []),
    // Always include user preference tags that are relevant to activities
    ...userTags.filter((t) => ['出片', '安静', '文艺', '运动', '户外', '室内', '亲子', '竞技', '聚会', '约会', '宠物友好', '自然'].includes(t)),
  ])];

  const diningTags = [...new Set([
    ...intent.inferred.dietary_hints,
    ...(isFamily ? ['亲子', '家庭聚餐'] : []),
    ...(isRomantic ? ['约会', '出片', '仪式感'] : []),
    ...(isParty ? ['聚会', '热闹'] : []),
    ...(hasSpecialOccasion ? ['纪念日', '仪式感'] : []),
    // Always include user preference tags relevant to dining
    ...userTags.filter((t) => ['仪式感', '聚会', '亲子', '约会', '出片', '性价比', '健康饮食', '精酿', '宠物友好'].includes(t)),
  ])];

  const leisureTags = [...new Set([
    ...(isFamily ? ['亲子', '室内'] : []),
    ...(isRomantic ? ['约会', '出片', '文艺'] : []),
    ...(isParty ? ['聚会', '室内'] : []),
    ...(isCultural ? ['文艺', '出片'] : []),
    // Always include user preference tags relevant to leisure
    ...userTags.filter((t) => ['出片', '安静', '文艺', '亲子', '室内', '竞技', '聚会', '约会'].includes(t)),
  ])];

  const plan: any[] = [];

  // Phase 1: Main activity
  if (phaseCount >= 1) {
    const phase1: any = {
      label: outdoorOk ? '户外活动' : '室内活动',
      activity_type: outdoorOk ? '户外活动' : '室内活动',
      categories: outdoorOk ? ['park', 'sports', 'entertainment'] : ['entertainment', 'museum', 'cafe', 'bar'],
      tags: activityTags,
      duration_hours: phaseCount === 1 ? duration : phaseCount === 2 ? duration * 0.55 : duration * 0.4,
      radius_km: intent.geo.radius_km,
    };

    if (adjustmentCtx?.affected_phase_indices && !adjustmentCtx.affected_phase_indices.includes(0)) {
      phase1.keep_from_previous = true;
      phase1.keep_index = 0;
    }
    plan.push(phase1);
  }

  // Phase 2: Dining
  if (phaseCount >= 2) {
    const budgetLevel = intent.constraints.budget_level;
    const phase2: any = {
      label: '餐饮',
      activity_type: '餐饮',
      categories: ['restaurant'],
      tags: diningTags,
      duration_hours: phaseCount === 2 ? duration * 0.45 : duration * 0.25,
      radius_km: 3,
    };
    if (budgetLevel) {
      phase2.price_level = budgetLevel === 1 ? [1, 2] : budgetLevel === 3 ? [2, 3] : undefined;
    }
    if (adjustmentCtx?.affected_phase_indices && !adjustmentCtx.affected_phase_indices.includes(1)) {
      phase2.keep_from_previous = true;
      phase2.keep_index = 1;
    }
    plan.push(phase2);
  }

  // Phase 3: Leisure / secondary activity
  if (phaseCount >= 3) {
    const phase3: any = {
      label: '休闲娱乐',
      activity_type: '休闲娱乐',
      categories: ['entertainment', 'shopping', 'museum', 'cafe', 'dessert', 'bar'],
      tags: leisureTags.length > 0 ? leisureTags : ['休闲'],
      duration_hours: duration * 0.35,
      radius_km: 3,
    };
    if (adjustmentCtx?.affected_phase_indices && !adjustmentCtx.affected_phase_indices.includes(2)) {
      phase3.keep_from_previous = true;
      phase3.keep_index = 2;
    }
    plan.push(phase3);
  }

  return plan;
}

function getPreviousPhase(previousPlan: any, index: number): any {
  const variants = previousPlan?.alternatives || [];
  const mainVariant = variants[previousPlan.recommended_index || 0] || variants[0];
  return mainVariant?.phases?.[index] || null;
}

