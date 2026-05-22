// Shared types for PlanPal

export interface LatLng {
  lat: number;
  lng: number;
}

export type POICategory = 'park' | 'restaurant' | 'entertainment' | 'shopping' | 'sports' | 'museum' | 'cafe' | 'dessert' | 'bar';
export type BookingMethod = 'online' | 'phone' | 'walk_in';
export type AvailabilityStatus = 'available' | 'limited' | 'full' | 'closed' | 'phone_only';
export type WeatherCondition = 'sunny' | 'cloudy' | 'rainy' | 'stormy';
export type PriceLevel = 1 | 2 | 3;

export interface POI {
  id: string;
  name: string;
  category: POICategory;
  subcategory: string;
  address: string;
  location: LatLng;
  rating: number;
  review_count: number;
  price_level: PriceLevel;
  price_per_person: number | null;
  tags: string[];
  highlights: string[];
  avg_duration_minutes: number;
  thumbnail_url: string;
  meituan_url: string;
  phone: string | null;
  booking_supported: boolean;
  booking_method: BookingMethod;
  opening_hours: string;
  children_friendly: boolean;
  pet_friendly: boolean;
  parking_available: boolean;
  photo_worthy: boolean;
  // RAG text fields (enriched from mock data)
  rich_description?: string;
  review_summary?: string[];
  menu_highlights?: string;
  travel_note?: string;
}

// Tool input/output types
export interface SearchPOIsInput {
  category: POICategory[];
  tags: string[];
  center: LatLng;
  radius_km: number;
  price_level?: PriceLevel[];
  min_rating?: number;
  limit?: number;
  exclude_ids?: string[];
  exclude_keywords?: string[];
}

export interface SearchPOIsOutput {
  pois: POI[];
  total_count: number;
}

export interface CheckAvailabilityInput {
  poi_ids: string[];
  datetime: string;
  party_size: number;
}

export interface CheckAvailabilityResult {
  poi_id: string;
  status: AvailabilityStatus;
  detail: string;
  wait_time_minutes?: number;
  available_slots?: string[];
  remaining_count?: number;
  phone?: string;
  booking_url?: string;
}

export interface CheckAvailabilityOutput {
  results: CheckAvailabilityResult[];
}

export interface EstimateRouteInput {
  origin: LatLng | string;
  destination: LatLng | string;
  mode: 'driving' | 'transit' | 'walking' | 'biking';
}

export interface EstimateRouteOutput {
  distance_km: number;
  duration_minutes: number;
  traffic_adjusted_duration_minutes: number;
  mode: string;
  route_summary: string;
  is_heavy_traffic: boolean;
}

export interface ReserveActivityInput {
  poi_id: string;
  item_type: 'table' | 'ticket' | 'court' | 'lane';
  datetime: string;
  party_size: number;
  special_requests?: string;
}

export interface ReserveActivityOutput {
  success: boolean;
  reservation_id?: string;
  confirmation_code?: string;
  details?: {
    venue_name: string;
    datetime: string;
    party_size: number;
    special_requests_status: string;
    cancellation_policy: string;
  };
  error_reason?: string;
  alternatives?: {
    poi_id: string;
    name: string;
    reason: string;
    available_time: string;
    price_per_person?: number;
  }[];
}

export interface PlaceOrderInput {
  poi_id: string;
  items: { name: string; quantity: number; specification?: string }[];
  delivery_address?: string;
  delivery_time?: string;
  is_delivery: boolean;
  note?: string;
}

export interface PlaceOrderOutput {
  success: boolean;
  order_id?: string;
  estimated_delivery_time?: string;
  total_price?: number;
  items_summary?: string;
  error?: string;
}

export interface GetWeatherInput {
  location: LatLng;
  date: string;
}

export interface GetWeatherOutput {
  temperature: { min: number; max: number };
  condition: WeatherCondition;
  precipitation_probability: number;
  outdoor_suitable: boolean;
  summary: string;
  hourly: { hour: number; temp: number; condition: string; precipitation_probability: number }[];
}

export interface SharePlanInput {
  plan_title: string;
  date: string;
  phases: {
    time: string;
    activity: string;
    venue_name: string;
    notes: string;
    reservation_id?: string;
  }[];
  total_duration: string;
  total_cost_estimate?: number;
  format: 'image' | 'link' | 'wechat_card';
}

export interface SharePlanOutput {
  success: boolean;
  share_url?: string;
  image_url?: string;
  summary_text: string;
}
