import fs from 'fs';
import path from 'path';
import { ReserveActivityInput, ReserveActivityOutput } from '../types';

interface ReservationData {
  default_success_rate: number;
  always_succeed: string[];
  always_fail: Record<string, {
    error_reason: string;
    alternatives: Array<{ poi_id: string; name: string; reason: string; price_per_person?: number }>;
  }>;
  generic_fallback: Array<{ poi_id: string; name: string; reason: string }>;
}

let reservationData: ReservationData | null = null;

function loadReservationData(): ReservationData {
  if (!reservationData) {
    reservationData = JSON.parse(
      fs.readFileSync(path.join(__dirname, 'mock-data', 'reservations.json'), 'utf-8')
    ) as ReservationData;
  }
  return reservationData;
}

let orderCounter = 1000;

export function reserveActivity(input: ReserveActivityInput): ReserveActivityOutput {
  const { poi_id, datetime, party_size, special_requests } = input;
  const data = loadReservationData();

  // Check always_succeed
  if (data.always_succeed.includes(poi_id)) {
    return buildSuccess(poi_id, datetime, party_size, special_requests);
  }

  // Check always_fail (for demo scenarios like 西贝)
  if (data.always_fail[poi_id]) {
    const failConfig = data.always_fail[poi_id];
    return {
      success: false,
      error_reason: failConfig.error_reason,
      alternatives: failConfig.alternatives.map(a => ({
        poi_id: a.poi_id,
        name: a.name,
        reason: a.reason,
        available_time: datetime,
        price_per_person: a.price_per_person,
      })),
    };
  }

  // Random failure based on default_success_rate
  if (Math.random() > data.default_success_rate) {
    return {
      success: false,
      error_reason: 'slot_full',
      alternatives: data.generic_fallback.map(a => ({
        poi_id: a.poi_id,
        name: a.name,
        reason: a.reason,
        available_time: datetime,
      })),
    };
  }

  return buildSuccess(poi_id, datetime, party_size, special_requests);
}

function buildSuccess(
  poi_id: string,
  datetime: string,
  party_size: number,
  special_requests?: string
): ReserveActivityOutput {
  orderCounter++;
  const reservationId = `RSV-${orderCounter}-${poi_id}`;
  const confirmCode = Math.random().toString(36).substring(2, 8).toUpperCase();

  return {
    success: true,
    reservation_id: reservationId,
    confirmation_code: confirmCode,
    details: {
      venue_name: poi_id,
      datetime,
      party_size,
      special_requests_status: special_requests ? `已备注: ${special_requests}` : '无特殊要求',
      cancellation_policy: '提前2小时可免费取消',
    },
  };
}
