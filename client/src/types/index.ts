export type AppStep = 'input' | 'confirm' | 'planning' | 'result' | 'execute' | 'share';

export interface PlanIntent {
  personas: { type: string; inferred: boolean; traits: string[]; age?: number }[];
  time_window: { target_date: string; start_after: string; duration_hours: number };
  geo: { radius_km: number; note: string };
  constraints: { budget_level: number; preference_tags: string[]; special_occasion?: string };
  inferred: { needs_child_seat: boolean; needs_photo_spots: boolean; needs_rest_breaks: boolean; pace: string; dietary_hints: string[]; pet_friendly?: boolean };
}

export interface PlanPhase {
  order: number;
  time_slot: string;
  activity_type: string;
  poi_id: string;
  poi_name: string;
  location?: { lat: number; lng: number };
  duration_minutes: number;
  travel_from_previous: number;
  reservation_needed: boolean;
  price_per_person?: number;
  meituan_url?: string;
  why_selected: string;
}

export interface PlanVariant {
  id: string;
  label: string;
  phases: PlanPhase[];
  total_cost: { tickets: number; dining: number; activity?: number; total: number };
  total_duration_minutes: number;
  total_travel_minutes: number;
  risk_flags: { level: string; message: string; mitigation: string }[];
}

export interface PlanResult {
  title: string;
  alternatives: PlanVariant[];
  recommended_index: number;
  weather?: { condition: string; outdoor_suitable: boolean; summary: string; temperature?: { min: number; max: number } };
}

export interface ExecutedStep {
  phase_order: number;
  poi_name: string;
  action: string;
  success: boolean;
  reservation_id?: string;
  confirmation_code?: string;
  details: string;
  replaced_from?: string;
  replaced_to?: string;
  replace_reason?: string;
}

export interface SSEEvent {
  type: string;
  [key: string]: any;
}
