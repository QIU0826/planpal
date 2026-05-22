import fs from 'fs';
import path from 'path';
import { POI, POICategory, SearchPOIsInput, SearchPOIsOutput } from '../types';
import { hybridSearch, isRAGReady } from '../rag/index';

let poiCache: POI[] | null = null;

function loadPOIs(): POI[] {
  if (!poiCache) {
    const data = fs.readFileSync(path.join(__dirname, 'mock-data', 'pois.json'), 'utf-8');
    poiCache = JSON.parse(data) as POI[];
  }
  return poiCache;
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

// ── Keyword-based search (fallback when RAG not available) ─────────

function keywordSearch(input: SearchPOIsInput): SearchPOIsOutput {
  const allPois = loadPOIs();
  const { category, tags, center, radius_km, price_level, min_rating, limit = 5, exclude_ids = [], exclude_keywords = [] } = input;

  let filtered = allPois.filter((p) => {
    if (category.length > 0 && !category.includes(p.category as POICategory)) return false;
    if (exclude_ids.includes(p.id)) return false;
    if (exclude_keywords.length > 0) {
      const matchKeyword = exclude_keywords.some((kw) =>
        p.name.includes(kw) ||
        p.subcategory.includes(kw) ||
        p.tags.some((t) => t.includes(kw)) ||
        p.highlights.some((h) => h.includes(kw))
      );
      if (matchKeyword) return false;
    }
    const dist = haversineDistance(center, p.location);
    if (dist > radius_km) return false;
    if (price_level && price_level.length > 0 && !price_level.includes(p.price_level)) return false;
    if (min_rating && p.rating < min_rating) return false;
    return true;
  });

  filtered.sort((a, b) => {
    const aTagMatch = tags.length > 0 ? tags.filter((t) => a.tags.includes(t)).length : 0;
    const bTagMatch = tags.length > 0 ? tags.filter((t) => b.tags.includes(t)).length : 0;
    const aDist = haversineDistance(center, a.location);
    const bDist = haversineDistance(center, b.location);
    const aScore = aTagMatch * 0.4 + a.rating * 0.1 - (aDist / radius_km) * 0.3 + (a.review_count / 50000) * 0.2;
    const bScore = bTagMatch * 0.4 + b.rating * 0.1 - (bDist / radius_km) * 0.3 + (b.review_count / 50000) * 0.2;
    return bScore - aScore;
  });

  const pois = filtered.slice(0, limit).map((p) => ({
    ...p,
    distance_km: Math.round(haversineDistance(center, p.location) * 10) / 10,
  }));

  return { pois: pois as any, total_count: filtered.length };
}

// ── Primary: Hybrid RAG search ─────────────────────────────────────

export async function searchPois(input: SearchPOIsInput): Promise<SearchPOIsOutput> {
  const { category, tags, center, radius_km, price_level, min_rating, limit = 5, exclude_ids = [], exclude_keywords = [] } = input;

  // If RAG is available, use hybrid search
  if (isRAGReady()) {
    try {
      const query = tags.join(' ') || '通用推荐';
      const results = await hybridSearch({
        query,
        tags,
        center,
        radiusKm: radius_km,
        category: category.length > 0 ? category : undefined,
        priceLevel: price_level,
        minRating: min_rating,
        excludeIds: exclude_ids,
        excludeKeywords: exclude_keywords,
        topK: limit,
      });

      const pois = results.map((r) => ({
        ...r.poi,
        distance_km: Math.round(haversineDistance(center, r.poi.location) * 10) / 10,
        _rag_scores: r.scores, // Attach RAG scores for PlanningPage visualization
      }));

      return { pois: pois as any, total_count: results.length };
    } catch (err) {
      console.warn('[search_pois] RAG search failed, falling back to keyword:', (err as Error).message);
    }
  }

  // Fallback: keyword search
  return keywordSearch(input);
}
