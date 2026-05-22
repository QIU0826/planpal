import { searchPois } from './search_pois';
import { checkAvailability } from './check_availability';
import { estimateRoute } from './estimate_route';
import { reserveActivity } from './reserve_activity';
import { placeOrder } from './place_order';
import { getWeather } from './get_weather';
import { sharePlan } from './share_plan';

type ToolFn = (input: any) => any;

interface ToolDef {
  name: string;
  fn: ToolFn;
  description: string;
}

const tools: Record<string, ToolDef> = {
  search_pois: { name: 'search_pois', fn: searchPois as ToolFn, description: '搜索周边POI' },
  check_availability: { name: 'check_availability', fn: checkAvailability, description: '批量检查可用性' },
  estimate_route: { name: 'estimate_route', fn: estimateRoute, description: '路线估算' },
  reserve_activity: { name: 'reserve_activity', fn: reserveActivity, description: '预订活动/餐厅' },
  place_order: { name: 'place_order', fn: placeOrder, description: '下单（外卖/鲜花/蛋糕）' },
  get_weather: { name: 'get_weather', fn: getWeather, description: '天气查询' },
  share_plan: { name: 'share_plan', fn: sharePlan, description: '生成分享卡片' },
};

export function getTool(name: string): ToolDef | undefined {
  return tools[name];
}

export function getAllToolDefs(): { name: string; description: string }[] {
  return Object.values(tools).map((t) => ({ name: t.name, description: t.description }));
}

export function executeTool(name: string, input: any): any {
  const tool = tools[name];
  if (!tool) throw new Error(`Unknown tool: ${name}`);

  try {
    const result = tool.fn(input);
    // Support both sync and async tool functions
    if (result && typeof result.then === 'function') {
      return result.catch((err: any) => {
        return { error: `Tool execution failed: ${err.message}`, tool: name };
      });
    }
    return result;
  } catch (err: any) {
    return { error: `Tool execution failed: ${err.message}`, tool: name };
  }
}
