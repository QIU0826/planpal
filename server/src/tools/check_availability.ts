import { CheckAvailabilityInput, CheckAvailabilityOutput, CheckAvailabilityResult } from '../types';
import { searchPois } from './search_pois';
import fs from 'fs';
import path from 'path';

interface AvailabilitySeed {
  poi_id: string;
  weekday_pattern: string;     // "always_available" | "peak_full" | "phone_only"
  weekend_pattern: string;
  capacity_seats: number;
  avg_wait_minutes: number;
}

let seeds: AvailabilitySeed[] | null = null;

function loadSeeds(): AvailabilitySeed[] {
  if (!seeds) {
    seeds = JSON.parse(fs.readFileSync(path.join(__dirname, 'mock-data', 'availability.json'), 'utf-8')) as AvailabilitySeed[];
  }
  return seeds!;
}

function isWeekend(dateStr: string): boolean {
  const d = new Date(dateStr);
  const day = d.getDay();
  return day === 0 || day === 6;
}

function isPeakHour(hour: number): boolean {
  return (hour >= 11 && hour <= 13) || (hour >= 17 && hour <= 19);
}

function getHour(dateStr: string): number {
  return new Date(dateStr).getHours();
}

export function checkAvailability(input: CheckAvailabilityInput): CheckAvailabilityOutput {
  const allSeeds = loadSeeds();
  const weekend = isWeekend(input.datetime);
  const hour = getHour(input.datetime);

  const results: CheckAvailabilityResult[] = input.poi_ids.map((poiId) => {
    const seed = allSeeds.find((s) => s.poi_id === poiId);
    if (!seed) {
      return { poi_id: poiId, status: 'available', detail: '无需预约，可直接前往' };
    }

    const pattern = weekend ? seed.weekend_pattern : seed.weekday_pattern;

    switch (pattern) {
      case 'always_available':
        return { poi_id: poiId, status: 'available', detail: '可预订' };

      case 'peak_full': {
        if (isPeakHour(hour)) {
          const waitTime = seed.avg_wait_minutes + Math.floor(Math.random() * 15);
          return {
            poi_id: poiId,
            status: 'full',
            detail: `高峰期已满座，预计排队${waitTime}分钟`,
            wait_time_minutes: waitTime,
          };
        }
        const remaining = Math.floor(Math.random() * 5) + 1;
        return {
          poi_id: poiId,
          status: 'limited',
          detail: `非高峰期，剩余${remaining}个时段可选`,
          available_slots: generateSlots(hour, remaining),
          remaining_count: remaining,
        };
      }

      case 'phone_only':
        return {
          poi_id: poiId,
          status: 'phone_only',
          detail: '该商家仅支持电话预订',
          phone: seed.avg_wait_minutes > 0 ? `010-${10000000 + Math.floor(Math.random() * 90000000)}` : undefined,
          booking_url: `https://meituan.com/poi/${poiId}`,
        };

      case 'walk_in_only':
        return { poi_id: poiId, status: 'available', detail: '无需预约，直接前往即可' };

      default:
        return { poi_id: poiId, status: 'available', detail: '可预订' };
    }
  });

  return { results };
}

function generateSlots(currentHour: number, count: number): string[] {
  const slots: string[] = [];
  let h = Math.max(currentHour + 1, 10);
  for (let i = 0; i < count; i++) {
    if (h > 21) break;
    slots.push(`${String(h).padStart(2, '0')}:00`);
    slots.push(`${String(h).padStart(2, '0')}:30`);
    h += 1;
  }
  return slots.slice(0, count);
}
