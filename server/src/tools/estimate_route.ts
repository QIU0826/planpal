import fs from 'fs';
import path from 'path';
import { EstimateRouteInput, EstimateRouteOutput } from '../types';

interface RouteMode {
  speed_kmh: number;
  label: string;
}

interface RushHour {
  start: number;
  end: number;
  multiplier: number;
}

interface RouteData {
  modes: Record<string, RouteMode>;
  rush_hours: RushHour[];
}

let routeData: RouteData | null = null;

function loadRouteData(): RouteData {
  if (!routeData) {
    routeData = JSON.parse(
      fs.readFileSync(path.join(__dirname, 'mock-data', 'routes.json'), 'utf-8')
    ) as RouteData;
  }
  return routeData;
}

function haversineDistance(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * sinLng * sinLng;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function estimateRoute(input: EstimateRouteInput): EstimateRouteOutput {
  const data = loadRouteData();
  const mode = input.mode || 'driving';
  const modeConfig = data.modes[mode] || data.modes.driving;

  // Calculate actual distance from coordinates
  let distance_km: number;
  if (typeof input.origin === 'object' && typeof input.destination === 'object') {
    distance_km = Math.round(haversineDistance(input.origin, input.destination) * 10) / 10;
    // Add 30% road factor (straight-line × 1.3 approximates actual road distance)
    distance_km = Math.round(distance_km * 1.3 * 10) / 10;
  } else {
    // Fallback for non-coordinate inputs
    distance_km = Math.round((1.5 + Math.random() * 8) * 10) / 10;
  }

  const hour = new Date().getHours();
  let trafficMultiplier = 1.0;

  for (const rh of data.rush_hours) {
    if (hour >= rh.start && hour <= rh.end) {
      trafficMultiplier = rh.multiplier;
      break;
    }
  }

  const baseDuration = (distance_km / modeConfig.speed_kmh) * 60;
  const duration = Math.round(baseDuration * trafficMultiplier);
  const isRushHour = trafficMultiplier > 1.0;

  return {
    distance_km,
    duration_minutes: duration,
    traffic_adjusted_duration_minutes: duration,
    mode,
    route_summary: `${modeConfig.label}约${distance_km}公里，${isRushHour ? '当前路况拥堵' : '当前路况畅通'}`,
    is_heavy_traffic: isRushHour,
  };
}
