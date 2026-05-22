import { executeTool } from '../tools/registry';
import { broadcast } from './sse';
import { waitForConfirmation } from '../tools/wait_for_confirmation';
import { getSession } from './session';

interface PlanVariant {
  id: string;
  phases: Array<{
    order: number;
    poi_id: string;
    poi_name: string;
    time_slot: string;
    reservation_needed: boolean;
    travel_from_previous?: number;
  }>;
  total_cost: { total: number };
}

export async function runExecutor(
  plan: PlanVariant,
  sessionId: string,
  partySize: number,
  datetime: string
): Promise<any> {
  const executedSteps: any[] = [];
  let succeeded = 0;
  let replaced = 0;
  let phoneNeeded = 0;

  const totalPhases = plan.phases.filter((p) => p.reservation_needed).length;
  broadcast(sessionId, 'execution_start', { total_steps: totalPhases });

  let stepCount = 0;

  for (const phase of plan.phases) {
    if (!phase.reservation_needed) {
      executedSteps.push({
        phase_order: phase.order,
        poi_name: phase.poi_name,
        action: 'skip',
        success: true,
        details: '无需预订，直接前往',
      });
      continue;
    }

    stepCount++;
    broadcast(sessionId, 'execution_progress', {
      current: stepCount,
      total: totalPhases,
      status: `正在预订 ${phase.poi_name}...`,
    });

    const result = executeTool('reserve_activity', {
      poi_id: phase.poi_id,
      item_type: phase.order === 2 ? 'table' : 'ticket',
      datetime: buildPhaseTime(datetime, phase.time_slot),
      party_size: partySize,
    });

    if (result.success) {
      succeeded++;
      executedSteps.push({
        phase_order: phase.order,
        poi_name: phase.poi_name,
        action: 'reserve',
        success: true,
        reservation_id: result.reservation_id,
        confirmation_code: result.confirmation_code,
        details: result.details?.cancellation_policy || '预订成功',
      });
      broadcast(sessionId, 'reservation_success', {
        phase: phase.order,
        poi_name: phase.poi_name,
        reservation_id: result.reservation_id,
      });
    } else if (result.alternatives?.length > 0) {
      // Auto-select first alternative and notify
      const alt = result.alternatives[0];
      broadcast(sessionId, 'reservation_failed', {
        phase: phase.order,
        original: phase.poi_name,
        error: result.error_reason,
        alternatives: result.alternatives,
      });

      // Auto-book the first alternative
      const altResult = executeTool('reserve_activity', {
        poi_id: alt.poi_id,
        item_type: phase.order === 2 ? 'table' : 'ticket',
        datetime: datetime,
        party_size: partySize,
      });

      if (altResult.success) {
        replaced++;
        executedSteps.push({
          phase_order: phase.order,
          poi_name: phase.poi_name,
          action: 'reserve',
          success: true,
          reservation_id: altResult.reservation_id,
          confirmation_code: altResult.confirmation_code,
          details: `原${phase.poi_name}已满 → 自动替换为${alt.name}`,
          replaced_from: phase.poi_name,
          replaced_to: alt.name,
          replace_reason: alt.reason,
        });
        broadcast(sessionId, 'reservation_replaced', {
          phase: phase.order,
          original: phase.poi_name,
          replacement: alt.name,
          reservation_id: altResult.reservation_id,
          reason: alt.reason,
        });
      } else {
        phoneNeeded++;
        executedSteps.push({
          phase_order: phase.order,
          poi_name: phase.poi_name,
          action: 'phone_required',
          success: false,
          details: '需自行电话预订',
          phone: alt.phone || '请查看美团详情页',
        });
      }
    } else {
      executedSteps.push({
        phase_order: phase.order,
        poi_name: phase.poi_name,
        action: 'failed',
        success: false,
        details: '预订失败，建议到店前致电确认',
      });
    }
  }

  // Smart delivery trigger: check intent for special occasions or custom tags
  const session = getSession(sessionId);
  const needsCake = checkNeedsDelivery(session, '蛋糕');
  const needsFlowers = checkNeedsDelivery(session, '鲜花');

  if (needsCake || needsFlowers) {
    const deliveryItems: { name: string; quantity: number }[] = [];
    if (needsCake) deliveryItems.push({ name: '6寸庆祝蛋糕', quantity: 1 });
    if (needsFlowers) deliveryItems.push({ name: '鲜花花束', quantity: 1 });

    stepCount++;
    broadcast(sessionId, 'execution_progress', {
      current: stepCount,
      total: totalPhases + 1,
      status: `正在下单${deliveryItems.map((i) => i.name).join('和')}...`,
    });

    const orderResult = executeTool('place_order', {
      poi_id: needsFlowers ? 'shop-003' : 'shop-004',
      items: deliveryItems,
      delivery_time: datetime,
      is_delivery: true,
    });

    executedSteps.push({
      phase_order: 99,
      poi_name: needsCake && needsFlowers ? '蛋糕+鲜花配送' : needsCake ? '蛋糕配送' : '鲜花配送',
      action: 'order',
      success: orderResult.success,
      order_id: orderResult.order_id,
      details: orderResult.success
        ? `${orderResult.items_summary}，预计${orderResult.estimated_delivery_time}送达`
        : '下单失败',
    });
  }

  // Generate share card
  const shareText = executedSteps
    .filter((s) => s.success)
    .map((s) => `${s.phase_order === 99 ? '🎂' : ''}${s.replaced_to || s.poi_name}${s.reservation_id ? ' ✅' : ''}`)
    .join(' → ');

  const summary = {
    total_steps: executedSteps.length,
    succeeded,
    replaced,
    phone_confirmation_needed: phoneNeeded,
    total_cost: plan.total_cost.total,
  };

  broadcast(sessionId, 'execution_complete', { executed_steps: executedSteps, summary, share_text: shareText });

  return { executed_steps: executedSteps, summary, share_text: shareText };
}

function buildPhaseTime(dateStr: string, timeSlot: string): string {
  const start = timeSlot.split('-')[0];
  return `${dateStr}T${start}:00+08:00`;
}

function checkNeedsDelivery(session: any, item: string): boolean {
  if (!session) return false;

  // Check custom tags (from user manual input or ConfirmPage tag selection)
  if (session.selected_tags?.some((t: string) => t.includes(item))) return true;

  // Check intent special occasion
  const special = session.intent?.constraints?.special_occasion;
  if (special) {
    if (item === '蛋糕' && ['生日', '纪念日', '周年'].some((s) => special.includes(s))) return true;
    if (item === '鲜花' && ['纪念日', '约会', '表白', '求婚'].some((s) => special.includes(s))) return true;
  }

  // Check preference tags for occasion hints
  const tags = session.intent?.constraints?.preference_tags || [];
  if (item === '蛋糕' && tags.includes('仪式感')) return true;
  if (item === '鲜花' && tags.includes('仪式感')) return true;

  // Check custom tags from adjustments
  const adjustments = session.adjustments || [];
  for (const adj of adjustments) {
    if (adj.text?.includes(item)) return true;
  }

  return false;
}
