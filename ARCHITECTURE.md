# PlanPal — 详细技术架构

## 1. 系统架构总览

```
┌─────────────────────────────────────────────────────────────────┐
│                         CLIENT (React 18)                        │
│                                                                 │
│  7 Pages:                                                        │
│   InputPage    ConfirmPage    PlanningPage    ResultPage         │
│   ExecutionPage    SharePage    SharePreviewPage                 │
│                                                                 │
│  Core Hooks:                                                    │
│   useSSE()         — EventSource 管理 + SSE事件分发              │
│   usePlanState()   — 全局规划状态管理 (step/session/intent/plan) │
│                                                                 │
│  UI: Tailwind CSS + Framer Motion                               │
│  State: useState + useCallback (no external state lib)          │
└───────────────────────────┬─────────────────────────────────────┘
                            │ REST + SSE
                            │
┌───────────────────────────┴─────────────────────────────────────┐
│                         SERVER (Express)                         │
│                                                                 │
│  Routes (server/src/routes/plan.ts):                            │
│   POST /api/plan/parse          — 意图解析 (→ Step 2 确认卡片)   │
│   POST /api/plan/confirm-intent/:id — 确认意图 → 继续规划        │
│   POST /api/plan/start          — Demo一键启动 (自续到Step 4)    │
│   GET  /api/plan/stream/:id     — SSE事件流                      │
│   GET  /api/plan/:id            — 获取方案详情                    │
│   POST /api/plan/confirm/:id    — 确认方案并执行预订              │
│   POST /api/plan/adjust/:id     — 微调方案                        │
│   POST /api/plan/share/:id      — 生成分享链接                    │
│   GET  /api/share/:token        — 获取分享数据(只读预览)          │
│                                                                 │
├─────────────────────────────────────────────────────────────────┤
│                       ORCHESTRATOR (server/src/agent/)           │
│                                                                 │
│  SessionManager (session.ts): 会话生命周期 (create/get/update)   │
│  StateMachine (orchestrator.ts): Step流转管理 + SSE广播          │
│  SSEBroadcaster (sse.ts): 单会话SSE推送 (事件广播/注册/注销)     │
│  LLM Client (llm.ts): DeepSeek V4 API封装 + JSON sanitize         │
│                                                                 │
├─────────────────────────────────────────────────────────────────┤
│                    AGENT LAYER (4 Agents)                        │
│                                                                 │
│  ┌───────────────┐ ┌───────────────┐ ┌───────────────┐         │
│  │ UNDERSTANDER  │ │   PLANNER     │ │   EXECUTOR    │         │
│  │               │ │               │ │               │         │
│  │ 输入: 自然语言 │ │ 输入: Intent  │ │ 输入: Plan    │         │
│  │ 输出: Intent  │ │ 输出: Plan    │ │ 输出: Result  │         │
│  │               │ │               │ │               │         │
│  │ 职责:          │ │ 职责:          │ │ 职责:          │         │
│  │ · 关键字解析  │ │ · 天气查询    │ │ · 顺序预订    │         │
│  │ · LLM 增强    │ │ · 动态Phase   │ │ · 三级降级    │         │
│  │ · Demo数据    │ │ · 多方案变体  │ │ · 智能配送    │         │
│  │               │ │ · 路线估算    │ │ · 分享卡片    │         │
│  └───────┬───────┘ └───────┬───────┘ └───────┬───────┘         │
│          │                 │                 │                   │
│  ┌───────┴─────────────────┴─────────────────┴───────┐          │
│  │                   ADJUSTER                        │          │
│  │                                                   │          │
│  │  输入: 用户反馈文本 + 当前Plan + 原始Intent        │          │
│  │  输出: AdjustmentOutput (phase_overrides + global) │          │
│  │                                                   │          │
│  │  职责:                                             │          │
│  │  · LLM语义解析 (runAdjuster)                       │          │
│  │  · Deterministic Fallback (adjusterFallback)       │          │
│  │  · Phase精确匹配 (POI名称/标签/活动类型)            │          │
│  │  · 排除关键词提取 + 偏好标签更新                    │          │
│  └───────────────────────────────────────────────────┘          │
│                                                                 │
├─────────────────────────────────────────────────────────────────┤
│                     TOOL SYSTEM (7 + 1 meta-tool)                │
│                                                                 │
│  Tool Registry (tools/registry.ts): 注册/查找/执行               │
│                                                                 │
│  search_pois.ts          — 关键词+评分+距离排序 (101 POI JSON)   │
│  check_availability.ts   — 批量可用性检查 (时间+人数敏感)         │
│  estimate_route.ts       — 路线距离+时间估算 (含拥堵系数)         │
│  reserve_activity.ts     — 预订门票/餐位 (含满座降级备选)         │
│  place_order.ts          — 外卖/鲜花/蛋糕下单                    │
│  get_weather.ts          — 天气查询 (Mock,预留和风天气API)        │
│  share_plan.ts           — 生成分享卡片文本                      │
│  wait_for_confirmation.ts — Meta-tool: 暂停等用户确认            │
│                                                                 │
│  Utilities:                                                      │
│  tools/utils/validate.ts  — Phase校验 (时间线+冲突+预算)          │
│  tools/utils/fallback.ts  — 降级策略 (扩大半径/放宽条件)          │
│                                                                 │
├─────────────────────────────────────────────────────────────────┤
│                     MOCK DATA LAYER                              │
│                                                                 │
│  pois.json (101条)           availability.json (可用性种子)       │
│  weather.json (天气Mock)      routes.json (路线/Mock)             │
│  reservations.json (预订)     orders.json (订单/Mock)             │
└─────────────────────────────────────────────────────────────────┘
```

---

## 2. 核心数据模型

### 2.1 PlanIntent（Understander输出）

```typescript
interface PlanIntent {
  personas: {
    type: string;           // "本人" | "伴侣" | "孩子" | "朋友们" | "长辈"
    inferred: boolean;      // 推断 vs 显式输入
    traits: string[];       // ["偏好拍照出片", "需要儿童设施"]
    age?: number;
  }[];
  time_window: {
    target_date: string;    // "2026-05-23"
    start_after: string;    // "14:00"
    duration_hours: number; // 4-6
    flexibility: 'flexible' | 'strict';
  };
  geo: {
    radius_km: number;      // 默认10
    note: string;           // "离家近"
  };
  constraints: {
    budget_level: 1 | 2 | 3;
    preference_tags: string[];    // ["亲子", "出片"]
    explicit_exclusions: string[]; // ["不吃辣"]
    special_occasion?: string;     // "结婚纪念日"
  };
  inferred: {
    needs_child_seat: boolean;
    needs_photo_spots: boolean;
    needs_rest_breaks: boolean;
    pace: 'relaxed' | 'normal' | 'tight';
    dietary_hints: string[];       // ["儿童菜单", "轻食"]
    pet_friendly: boolean;
  };
}
```

### 2.2 PlanResult（Planner输出）

```typescript
interface PlanResult {
  title: string;                    // "周六下午一家三口朝阳公园半日游"
  alternatives: PlanVariant[];      // 2-3个方案变体
  recommended_index: number;        // 推荐方案索引 (默认0)
  weather: WeatherOutput;
}

interface PlanVariant {
  id: string;                       // "variant-1"
  label: string;                    // "最佳推荐" | "更实惠" | "更网红"
  phases: PlanPhase[];
  total_cost: { tickets: number; dining: number; delivery: number; total: number };
  total_duration_minutes: number;
  total_travel_minutes: number;
  risk_flags: { level: string; message: string; mitigation: string }[];
}

interface PlanPhase {
  order: number;                    // 1, 2, 3
  time_slot: string;                // "14:00-16:00"
  activity_type: string;            // "户外活动" | "餐饮" | "休闲娱乐"
  poi_id: string;
  poi_name: string;
  location?: { lat: number; lng: number };
  duration_minutes: number;
  travel_from_previous: number;     // 从上个POI过来耗时(分钟)
  reservation_needed: boolean;
  price_per_person: number;
  meituan_url: string;
  tags: string[];
  highlights: string[];
  why_selected: string;             // 推荐理由
}
```

### 2.3 POI 数据模型 (server/src/types/index.ts)

```typescript
interface POI {
  id: string;
  name: string;
  category: 'park' | 'restaurant' | 'entertainment' | 'shopping' | 'sports' | 'cafe' | 'dessert' | 'bar';
  subcategory: string;
  address: string;
  location: { lat: number; lng: number };
  rating: number;                   // 1.0-5.0
  review_count: number;
  price_level: 1 | 2 | 3;
  price_per_person: number | null;
  tags: string[];                   // ["亲子", "户外", "免费"]
  highlights: string[];             // ["有儿童游乐区", "免费入园"]
  avg_duration_minutes: number;
  thumbnail_url: string;
  meituan_url: string;
  phone: string | null;
  booking_supported: boolean;
  booking_method: 'online' | 'phone' | 'walk_in';
  opening_hours: string;
  children_friendly: boolean;
  pet_friendly: boolean;
  parking_available: boolean;
  photo_worthy: boolean;
}
```

**实际POI分布** (101条，3985行JSON):

| 类别 | ID前缀 | 数量 | 用途 |
|------|--------|------|------|
| 餐厅 | rest-, res- | 44 | 主力，覆盖中餐/西餐/日料/火锅/烧烤 |
| 娱乐 | ent- | 24 | 密室/桌游/KTV/手工坊/VR |
| 公园 | park- | 10 | 城市公园/主题乐园/运动公园 |
| 购物 | shop- | 8 | 商场/书店/潮玩/花店 |
| 运动 | sport-, sports- | 8 | 射箭/攀岩/骑行/健身房 |
| 咖啡 | cafe- | 3 | 独立咖啡馆 |
| 甜品 | dessert- | 2 | 冰淇淋/蛋糕店 |
| 酒吧 | bar- | 2 | 精酿/鸡尾酒吧 |

### 2.4 会话状态（SessionState）

```typescript
interface SessionState {
  id: string;
  step: number;
  created_at: string;
  updated_at: string;
  geo_granted: boolean;
  geo_location?: { lat: number; lng: number };
  raw_input?: string;
  intent?: any;
  selected_tags: string[];
  plan?: any;
  selected_variant_id?: string;
  adjustments: { text: string; timestamp: string }[];
  execution_result?: any;
  share_token?: string;
  peer_feedback?: any;
  demo_mode: boolean;
  demo_scenario?: 'family' | 'friends';
}
```

---

## 3. Agent 详细设计

### 3.1 Agent 1: Understander（意图理解）

**触发**: Step 1 → Step 2  
**实现**: `server/src/agent/understander.ts` (215行)  
**策略**: 关键字解析器 (deterministic, ~30+ patterns) → LLM 补充增强 (1.2s超时)  

```
流程:
  1. parseIntentFromKeywords(rawInput)
     → 角色检测 (老婆/孩子/朋友/长辈/宠物)
     → 时间检测 (明天/周六/下午/3-5小时)
     → 预算检测 (便宜/高档/性价比)
     → 偏好检测 (户外/室内/出片/竞技/喝酒)
     → 日期推断 (明天→+1d, 周六→next Sat)
  2. LLM enrichment (Promise.race 1.2s timeout)
     → 补充遗漏的personas/tags/dietary/special_occasion
     → 关键字结果优先 (merge, not replace)
  3. runUnderstanderDemo(scenario) — Demo直接返回预设Intent
```

**关键设计**: 关键字解析器保证基础输出不依赖LLM，LLM仅做锦上添花。

### 3.2 Agent 2: Planner（方案规划）

**触发**: Step 3  
**实现**: `server/src/agent/planner.ts` (673行)  
**策略**: 动态Phase计划 + 多路方案变体生成  

```
流程:
  1. get_weather(location, date)
  2. buildPhasePlan(intent, weather)
     → 根据duration决定1/2/3个Phase
     → 根据tags决定Phase类型(户外/餐饮/休闲)
     → 根据budget_level设定价格过滤
  3. For each phase:
     → search_pois(category, tags, center, radius, exclusions)
     → check_availability(top3_ids, datetime, party_size)
     → estimate_route(prev_location, best_poi.location)
     → broadcast phase_decided
  4. buildVariants(phaseCandidates, intent):
     → variant-1: 最佳推荐 (top pick from each phase)
     → variant-2: 更实惠 (lowest price pick)
     → variant-3: 更网红 (highest rating pick)
     → dedup by POI sequence hash
  5. Demo: runPlannerDemo('family'|'friends') — 预设数据 + 模拟延迟
```

**Demo家庭场景亮点**:  
- 西贝满座 → 自动fallback到云海肴，SSE广播 `fallback_triggered`  
- 惊喜发现: "Venchi冰淇淋 🍦 评分4.8" (surprise_found)

**Demo朋友场景亮点**:  
- weather.outdoor_suitable=false → 全程室内方案  
- SSE广播 `weather_alert`

### 3.3 Agent 3: Executor（自动执行）

**触发**: Step 6  
**实现**: `server/src/agent/executor.ts` (224行)  

```
流程:
  For each phase (reservation_needed=true):
    → reserve_activity(poi_id, datetime, party_size)
    → 成功 ✅: 记录reservation_id
    → 失败 ❌ (有alternatives):
        → 自动预订第1个替代 (auto-replace)
        → broadcast reservation_replaced
    → 失败 ❌ (无alternatives):
        → broadcast reservation_failed
        → 标记需电话确认

  智能配送触发 (checkNeedsDelivery):
    → 检测special_occasion===生日/纪念日 → +蛋糕
    → 检测custom_tags含"蛋糕"/"鲜花" → +对应配送
    → place_order(delivery_items)
```

**三级降级策略**:

| 级别 | 触发条件 | 处理方式 | 用户感知 |
|------|---------|---------|---------|
| Tier 1 | 预订失败但有备选 | 自动替换1个最优项 | "XX已满，已换为YY" + 推荐理由 |
| Tier 2 | 备选也失败 | 标记需电话确认 | "建议到店前致电确认" |
| Tier 3 | 不可在线预订 | 显示电话 | "该店仅支持电话预订" |

### 3.4 Agent 4: Adjuster（智能微调）

**触发**: 用户在ResultPage输入调整文本  
**实现**: `server/src/agent/adjuster.ts` (390行)  

```
流程:
  1. runAdjuster(feedback, plan, intent)
     → 尝试 LLM (adjuster prompt)
     → 失败 → adjusterFallback (deterministic)
  2. Phase匹配:
     → POI名称子串匹配 (≥2 chars)
     → 标签/活动类型/高亮文本匹配
     → 排除关键词字符级匹配
     → 活动类型语义匹配 (吃→餐饮, 玩→活动, 手工→休闲)
  3. 输出 AdjustmentOutput:
     → affected_phase_indices: number[]
     → phase_overrides: { include_tags, exclude_tags, exclude_poi_keywords, ... }
     → global_overrides: { budget_level, time_offset }
  4. Orchestrator合并:
     → 更新intent.constraints
     → 受影响Phase重新调用planner
     → 未受影响Phase keep_from_previous=true
     → broadcast plan_ready (新方案)
```

---

## 4. SSE 事件协议

所有事件通过 `GET /api/plan/stream/:id` 推送，`server/src/agent/sse.ts` 管理连接。

```typescript
// 已实现的事件类型 (与orchestrator/planner/executor中broadcast对齐)
type SSEEvent =
  // 生命周期
  | { type: 'session_start'; session_id: string }
  | { type: 'step_change'; from: number; to: number; label: string }

  // 理解阶段
  | { type: 'intent_parsed'; intent: PlanIntent }

  // 规划阶段 (实时进度)
  | { type: 'search_start'; phase: number; category: string }
  | { type: 'search_result'; phase: number; pois: POI[] }
  | { type: 'availability_result'; phase: number; results: AvailabilityResult[] }
  | { type: 'route_calculated'; from: string; to: string; duration: number }
  | { type: 'phase_decided'; phase: number; selected_poi: object; reason: string }
  | { type: 'surprise_found'; message: string; poi: object }
  | { type: 'fallback_triggered'; original: string; reason: string; replacement: string; why: string }
  | { type: 'weather_result'; weather: WeatherOutput }
  | { type: 'weather_alert'; message: string }

  // 方案阶段
  | { type: 'plan_ready'; plan: PlanResult }

  // 执行阶段
  | { type: 'execution_start'; total_steps: number }
  | { type: 'execution_progress'; current: number; total: number; status: string }
  | { type: 'reservation_success'; phase: number; poi_name: string; reservation_id: string }
  | { type: 'reservation_failed'; phase: number; original: string; error: string; alternatives: object[] }
  | { type: 'reservation_replaced'; phase: number; original: string; replacement: string; reservation_id: string; reason: string }
  | { type: 'execution_complete'; executed_steps: object[]; summary: object; share_text: string }

  // 微调阶段
  | { type: 'adjustment_received'; adjustment: string }
  | { type: 'adjustment_analyzed'; result: object }

  // 全局
  | { type: 'error'; message: string }
  | { type: 'done'; plan_id: string; result: ExecutionResult };
```

---

## 5. 前端组件树（实际实现）

```
App (App.tsx — 步骤路由 + SSE连接 + 自定跳转)
│
├── InputPage (Step: input)
│   ├── 品牌标语 (h1 "PlanPal")
│   ├── 大文本框 (placeholder随机3选1)
│   ├── 意图胶囊 × 3 (亲子放电 / 纪念日约会 / 朋友聚聚)
│   └── Demo场景按钮 × 2 (家庭出游 / 朋友聚会)
│
├── ConfirmPage (Step: confirm)
│   ├── 要素视觉卡片 (👨‍👩‍👧 | 🕑 周六 | 📍 10km)
│   ├── 智能标签多选 (toggleable, 默认全选)
│   ├── 自定义标签输入 (添加/删除)
│   ├── 智能贴心问 (仪式感→蛋糕/鲜花)
│   └── ActionBar ([就这些开始规划] [跳过])
│
├── PlanningPage (Step: planning)
│   ├── 标题 + 状态文案 (动态切换)
│   ├── 进度条 (SSE事件驱动的分段百分比)
│   └── Moment Feed (SSE事件渲染为可视化日志流)
│       ├── weather_result → 天气卡片
│       ├── weather_alert → 应急切换提示
│       ├── fallback_triggered → 满座替换提示
│       ├── surprise_found → 小惊喜卡片
│       ├── phase_decided → 阶段性成果
│       └── plan_ready → 方案就绪
│
├── ResultPage (Step: result)
│   ├── 天气信息行 (温度+条件+摘要)
│   ├── 方案选择器 (3方案横滑卡片: 最佳推荐/更实惠/更网红)
│   ├── 主方案卡片
│   │   ├── Card标题 (方案名 + 总时长 + 总路程)
│   │   ├── Phase行 × N (图标+时间槽+POI名+美团链接+推荐理由)
│   │   ├── 天气贴心提示 (☀️→防晒, 🌧️→雨伞, 傍晚→带外套)
│   │   ├── 费用汇总 (门票+餐饮+人均)
│   │   └── 风险标注 (levelinfo/warning)
│   ├── 微调对话区 (输入框+调整按钮+加载状态)
│   └── CTA按钮
│       ├── [⚡ 一键确认全部预订]
│       ├── [💾 先保存稍后执行] (localStorage)
│       └── [🔄 换个方案看看] (循环切换方案)
│
├── ExecutionPage (Step: execute)
│   ├── 标题 + 进度状态 (animated)
│   ├── 步骤列表 (pending→running→success/replaced/failed/skipped)
│   ├── 进度条 (gradient bar)
│   └── 完成提示
│
├── SharePage (Step: share)
│   ├── 完成标题 + 预订摘要
│   ├── 执行详情 (每步结果+替换理由)
│   ├── 出行清单 (weather-driven checklist)
│   ├── 分享卡片预览 (gradient背景+timeline+费用)
│   ├── Canvas海报生成 (750×1000, 3:4比例, 离线下载)
│   └── 操作按钮 ([复制链接] [生成分享海报] [重新规划])
│
└── SharePreviewPage (路由: /share/:token)
    └── 只读方案预览 (不含交互控件)
```

---

## 6. Demo Mode 设计

### 6.1 触发方式

```
前端按钮: InputPage → "家庭出游" → onStartDemo('family')
                         "朋友聚会" → onStartDemo('friends')

后端: POST /api/plan/start { demo_mode: true, demo_scenario: 'family'|'friends' }
      → orchestrator.parseIntent → runUnderstanderDemo
      → auto-continue 到 runPlannerDemo → SSE广播所有预设事件
      → 前端自动跳转 input→planning→result (无需确认页)
```

### 6.2 与正常模式的区别

| 维度 | 正常模式 | Demo模式 |
|------|---------|---------|
| Intent | LLM + 关键字解析器 | 预设JSON (runUnderstanderDemo) |
| Plan | 动态PhasePlan + 真实Tool调用 | 预设方案 + 模拟延迟 + SSE重放 |
| Execution | 真实调用reserve_activity | 正常调用 (也是Mock API) |
| 确认页 | 出现，用户需交互 | 跳过 (Demo auto-continue) |

### 6.3 两个Demo场景

**场景A: 家庭出游** (`demo_scenario='family'`)
- Intent: 本人+妻子+5岁孩子, 周六14:00, 5小时, 预算2级
- SSE事件序列: weather → search phase1 → availability → search phase2 → fallback(西贝满座→云海肴) → surprise(Venchi冰淇淋) → search phase3 → plan_ready
- 3方案: 最佳推荐(公园+云海肴+手工坊) / 更实惠(公园+大跃+继续逛) / 更网红(蓝港+西贝+手工坊)
- 亮点: 满座自动替换 + 小惊喜 + 三方案差异化

**场景B: 朋友聚会+下雨** (`demo_scenario='friends'`)
- Intent: 本人+4个朋友, 周六14:00, 4小时, 预算1级
- SSE事件序列: weather(rainy→outdoor_suitable=false) → weather_alert → search phase1(室内) → surprise(潮玩店) → search phase2(精酿) → plan_ready
- 3方案: 最佳推荐(密室+京A) / 更实惠(VR+大跃) / 更网红(射箭+京A)
- 亮点: 天气检测→自动切室内 + 精酿/竞技标签匹配

---

## 7. 数据流示意

### 7.1 主流程数据流

```
用户输入 (自然语言)
  │
  ▼
Understander ──→ PlanIntent ──→ 前端 ConfirmPage
  │ (关键字+LLM)                      │
  │                            用户选标签+确认
  │                                    │
  ▼                                    ▼
Planner ◄────────────────── PlanIntent + Tags
  │
  │ search_pois / check_availability / estimate_route / get_weather
  │ (广播: weather_result → search_start → search_result →
  │        availability_result → phase_decided → surprise_found)
  │
  ▼
PlanResult (3变体) ──→ 前端 ResultPage
  │                         │
  │                   用户微调 (Adjuster)
  │                         │
  ▼                         ▼
Executor ◄────────── Confirmed PlanVariant
  │
  │ reserve_activity / place_order (顺序)
  │ 失败→降级(Tier1自动替换→Tier2备选→Tier3电话)
  │ (广播: execution_start → execution_progress →
  │        reservation_success/reservation_replaced)
  │
  ▼
ExecutionResult ──→ 前端 SharePage (摘要+分享卡片+海报)
```

### 7.2 微调数据流（Step 4 内循环）

```
用户: "不想去陶然手工坊，换个安静的"
  │
  ▼
Adjuster → 解析: intent=replace_phase, affected=[2]
  │         排除关键词: ["手工", "陶艺", "陶然"]
  │         纳入标签:   ["安静", "文艺"]
  │
  ▼
Orchestrator:
  → modifiedIntent = { ...intent, constraints更新, _adjustment: adjustResult }
  → Planner重新搜索 phase 2 (Phase 0和1 keep_from_previous=true)
  │
  ▼
新PlanResult → broadcast plan_ready → 前端更新ResultPage
```

### 7.3 同伴确认数据流

```
用户点击"复制链接"
  │
  ▼
POST /api/plan/share/:id → share_token
  │
  ▼
分享链接: {baseUrl}/share/{token}
  │
  ▼
同伴打开 → SharePreviewPage (GET /api/share/:token → 只读预览)
```

---

## 8. 关键非功能性决策

| 决策 | 选择 | 理由 |
|------|------|------|
| LLM调用策略 | 2-5次/完整流程 | Understander 0-1次 + Planner 0-3次 + Adjuster 0-1次 |
| LLM模型 | DeepSeek V4 Chat | OpenAI兼容API，性价比优选 |
| 意图解析主策略 | 关键字解析器 + LLM补充 | 确定性基线保证0延迟输出，LLM锦上添花 |
| 工具调用 | 同步顺序 (非ReAct) | Mock数据毫秒级返回，无需并行优化 |
| 状态持久化 | 内存Map (非Redis/SQLite) | Hackathon Demo，无外部依赖需求 |
| SSE vs WebSocket | SSE (单向推送) | 全流程仅服务端→客户端推送，EventSource自带重连 |
| 前端动画库 | Framer Motion | 轻量，API友好，AnimatePresence开箱即用 |
| CSS方案 | Tailwind CSS | 快速开发，JIT编译体积小 |
| 移动端适配 | 响应式 (max-w-xl居中) | 不单独做移动版，手机浏览器可用 |
| 天气API | Mock (预留和风天气) | 和风天气免费API，当前Mock覆盖晴/雨/温度 |
| 草稿保存 | localStorage | 手动触发，无定时自动保存 |

---

## 9. API 端点全景

| 端点 | 方法 | 说明 | 请求体 | 响应 |
|------|------|------|--------|------|
| `/api/health` | GET | 健康检查 | — | `{ status:'ok', name:'PlanPal' }` |
| `/api/plan/parse` | POST | 意图解析 | `{ input, lat?, lng? }` | `{ session_id }` |
| `/api/plan/confirm-intent/:id` | POST | 确认意图→继续规划 | `{ selected_tags, custom_tags }` | `{ status, plan_id }` |
| `/api/plan/start` | POST | Demo一键启动 | `{ demo_mode, demo_scenario }` | `{ session_id }` |
| `/api/plan/stream/:id` | GET | SSE事件流 | — | SSE stream |
| `/api/plan/:id` | GET | 获取方案详情 | — | `{ session_id, step, intent, plan, ... }` |
| `/api/plan/confirm/:id` | POST | 确认方案并执行 | `{ variant_id? }` | ExecutionResult |
| `/api/plan/adjust/:id` | POST | 微调方案 | `{ adjustment }` | PlanResult |
| `/api/plan/share/:id` | POST | 生成分享链接 | — | `{ share_url, share_token }` |
| `/api/share/:token` | GET | 获取分享数据 | — | `{ plan, execution }` |

---

## 10. 实际目录结构

```
weekend-planner/
├── CLAUDE.md                      # 项目总控 (当前文件)
├── ARCHITECTURE.md                # 详细架构 (本文件)
├── package.json                   # monorepo根 (workspace scripts)
│
├── client/
│   ├── package.json
│   ├── vite.config.ts
│   ├── tailwind.config.js
│   ├── postcss.config.js
│   ├── tsconfig.json
│   ├── index.html
│   └── src/
│       ├── main.tsx               # React入口
│       ├── App.tsx                 # 步骤路由 + SSE + 状态
│       ├── index.css               # Tailwind + 全局样式
│       ├── types/
│       │   └── index.ts           # 前端类型 (AppStep, PlanIntent, PlanResult, ...)
│       ├── hooks/
│       │   ├── usePlanState.ts    # 全局规划状态管理 (step/session/intent/plan)
│       │   └── useSSE.ts          # SSE EventSource封装 + 重连
│       └── components/
│           ├── InputPage.tsx       # Step 1: 输入 + 胶囊 + Demo入口
│           ├── ConfirmPage.tsx     # Step 2: 可视化确认 + 标签选择 + 贴心问
│           ├── PlanningPage.tsx    # Step 3: SSE进度可视化 (moment feed)
│           ├── ResultPage.tsx      # Step 4: 方案呈现 + 微调 + 变体切换
│           ├── ExecutionPage.tsx   # Step 5-6: 执行动画 + 进度
│           ├── SharePage.tsx       # 分享摘要 + 海报生成 + 出行清单
│           └── SharePreviewPage.tsx# 同伴只读预览 (/share/:token)
│
├── server/
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── index.ts               # Express入口 (port 3001)
│       ├── types/
│       │   └── index.ts           # 后端类型 (POI, Tool I/O, Weather, ...)
│       ├── routes/
│       │   └── plan.ts            # 8个API端点 + share路由
│       ├── agent/
│       │   ├── orchestrator.ts    # 状态机 + 流程编排 (parseIntent→continueToPlanning→confirmAndExecute→adjustPlan)
│       │   ├── understander.ts    # Agent 1: 关键字解析器 + LLM增强 + Demo数据
│       │   ├── planner.ts         # Agent 2: 动态PhasePlan + 3方案变体 + Demo双场景
│       │   ├── executor.ts        # Agent 3: 顺序预订 + 三级降级 + 智能配送
│       │   ├── adjuster.ts        # Agent 4: LLM语义解析 + Deterministic Fallback
│       │   ├── session.ts         # 内存Map会话管理 + share token store
│       │   ├── sse.ts             # SSE类 + 连接管理 + broadcast
│       │   ├── llm.ts             # DeepSeek V4 API封装 + prompt加载 + JSON sanitize
│       │   └── prompts/
│       │       ├── understander.txt
│       │       ├── planner.txt
│       │       ├── executor.txt
│       │       └── adjuster.txt
│       ├── rag/
│       │   ├── index.ts              # RAG入口 (hybridSearch + MMR去重)
│       │   ├── embedder.ts           # TF-IDF 2795维 + BGE 512d本地模型
│       │   └── vectorStore.ts        # LanceDB向量库封装
│       ├── models/
│       │   └── bge-small-zh-v1.5/    # BGE中文嵌入模型 (24MB ONNX + tokenizer)
│       └── tools/
│           ├── registry.ts        # Tool注册/查找 (7 tools + 1 meta)
│           ├── search_pois.ts     # 关键字+评分+距离排序 (101 POI, 67行)
│           ├── check_availability.ts
│           ├── estimate_route.ts
│           ├── reserve_activity.ts
│           ├── place_order.ts
│           ├── get_weather.ts
│           ├── share_plan.ts
│           ├── wait_for_confirmation.ts
│           ├── utils/
│           │   ├── validate.ts
│           │   └── fallback.ts
│           └── mock-data/
│               ├── pois.json          # 101 POI, 3985行
│               ├── availability.json  # 可用性种子
│               ├── weather.json       # 天气Mock
│               ├── routes.json        # 路线Mock
│               ├── reservations.json  # 预订Mock
│               └── orders.json        # 订单Mock
│
├── tools/                         # 空目录 (预留工具脚本)
└── docs/
    └── ppt-brief.md               # PPT制作简报 (给队友看)
```
