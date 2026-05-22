// Fallback strategy for tool call failures

type FallbackTier = 1 | 2 | 3;

interface FallbackAction {
  tier: FallbackTier;
  action: 'retry' | 'degrade' | 'handoff';
  message: string;
  degradedResult?: any;
}

const MAX_RETRIES = 2;
const RETRY_BACKOFF_MS = [500, 1500];

export function getFallbackStrategy(
  toolName: string,
  attemptCount: number,
  error: Error
): FallbackAction {
  if (attemptCount < MAX_RETRIES) {
    return {
      tier: 1,
      action: 'retry',
      message: `正在重试 ${toolName}（第${attemptCount + 1}次）...`,
    };
  }

  switch (toolName) {
    case 'search_pois':
      return {
        tier: 2,
        action: 'degrade',
        message: '搜索超时，将使用已知POI数据',
        degradedResult: { pois: [], total_count: 0 },
      };

    case 'check_availability':
      return {
        tier: 2,
        action: 'degrade',
        message: '无法获取实时可用性，假设所有位置均可前往。建议到店前致电确认。',
        degradedResult: { results: [] },
      };

    case 'reserve_activity':
      return {
        tier: 2,
        action: 'degrade',
        message: '预订失败，已将该步骤标记为"需自行确认"。',
        degradedResult: { success: false, error_reason: 'tool_failed', alternatives: [] },
      };

    case 'place_order':
      return {
        tier: 2,
        action: 'degrade',
        message: '下单失败，已保存订单草稿，可稍后重试。',
        degradedResult: { success: false, error: 'Tool failure, order saved as draft' },
      };

    default:
      return {
        tier: 3,
        action: 'handoff',
        message: `工具 ${toolName} 暂时不可用，已跳过此步骤。`,
      };
  }
}
