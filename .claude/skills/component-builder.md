---
name: component-builder
description: Quickly build React components following PlanPal conventions. Use when creating new components, pages, or features.
type: skill
---

# Component Builder Skill

## When to use
- Creating new React components
- Building new pages
- Adding features to existing components
- User says "build a component for X"

## Component template

```tsx
import { memo } from "react";

interface Props {
  data?: SomeType;
  loading?: boolean;
  error?: string | null;
  onAction?: () => void;
}

function ComponentName({ data, loading, error, onAction }: Props) {
  // 1. Loading state
  if (loading) {
    return (
      <div className="flex justify-center items-center py-10">
        <div className="w-8 h-8 border-2 border-brand-200 border-t-brand-500 rounded-full animate-spin" />
      </div>
    );
  }

  // 2. Error state
  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-700 text-sm">
        {error}
      </div>
    );
  }

  // 3. Empty state
  if (!data) {
    return (
      <div className="text-center py-10 text-gray-400">
        <p>暂无数据</p>
      </div>
    );
  }

  // 4. Normal state
  return (
    <div className="bg-white border border-gray-100 rounded-2xl p-6">
      {/* component content */}
    </div>
  );
}

export default memo(ComponentName);
```

## Project conventions
1. Use `memo()` for all presentational components
2. Always handle loading | error | empty | normal states
3. Use default exports for components
4. Props interface named `Props`
5. Use Tailwind CSS for all styling — no inline styles, no CSS-in-JS
6. Colors: brand amber for primary, teal for success, gray for neutral
7. Rounded corners: `rounded-2xl` for cards, `rounded-full` for buttons/pills
8. Shadows: very light (`shadow-sm` or custom subtle shadows), no heavy drop shadows
9. Typography: system font stack (PingFang SC preferred for Chinese)

## File organization
```
client/src/
├── components/
│   ├── LandingPage.tsx       # 定位引导页
│   ├── InputPage.tsx         # 自然语言输入
│   ├── ConfirmPage.tsx       # 标签确认 + 贴心问
│   ├── PlanningPage.tsx      # SSE进度可视化
│   ├── ResultPage.tsx        # 方案呈现 + 微调对话
│   ├── PeerReviewPage.tsx    # 同伴确认
│   ├── ConfirmExecutePage.tsx # 确认执行
│   ├── ExecutionPage.tsx     # 执行动画
│   ├── SharePage.tsx         # 分享卡片
│   ├── PoiCard.tsx           # POI卡片
│   ├── PlanTimeline.tsx       # 时间轴
│   ├── TagSelector.tsx        # 标签选择器
│   ├── CostSummary.tsx        # 费用汇总
│   ├── RiskBadge.tsx          # 风险标注
│   └── AdjustmentChat.tsx     # 微调对话区
├── hooks/
│   ├── useSSE.ts             # SSE连接管理
│   ├── usePlanState.ts       # 全局规划状态
│   └── useDemoMode.ts        # Demo模式
└── types/
    └── index.ts              # 共享类型定义
```

## Motion conventions (Framer Motion)
1. Scroll entry: `initial={{ opacity: 0, y: 12 }}` → `animate={{ opacity: 1, y: 0 }}` with `duration: 0.6`
2. List stagger: `staggerChildren: 0.08` for list items
3. Hover: `whileHover={{ scale: 1.02 }}` for cards, `whileTap={{ scale: 0.98 }}` for buttons
4. Page transitions: `AnimatePresence` with `mode="wait"`
5. Spring physics: `type: "spring", stiffness: 100, damping: 20`
6. Animate only `transform` and `opacity` — never `width`/`height`/`top`/`left`
