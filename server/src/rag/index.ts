// RAG search — hybrid semantic + tag + geo retrieval (BGE dense vectors)

import fs from 'fs';
import path from 'path';
import { POI, LatLng } from '../types';
import { initVectorStore, searchSimilar } from './vectorStore';
import { initEmbedder, isDenseReady } from './embedder';

let pois: POI[] = [];
let initialized = false;

// ── Load & Init ────────────────────────────────────────────────────

function loadPOIs(): POI[] {
  if (pois.length > 0) return pois;
  const data = fs.readFileSync(
    path.join(__dirname, '..', 'tools', 'mock-data', 'pois.json'),
    'utf-8'
  );
  pois = JSON.parse(data) as POI[];
  return pois;
}

export async function initRAG(): Promise<void> {
  if (initialized) return;
  const allPois = loadPOIs();
  await initVectorStore(allPois);
  initialized = true;
  console.log('[RAG] Initialized with', allPois.length, 'POIs (BGE:', isDenseReady() ? '512d dense' : 'TF-IDF sparse', ')');
}

// ── Haversine ──────────────────────────────────────────────────────

function haversineDistance(a: LatLng, b: LatLng): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      sinLng * sinLng;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

// ── Tag Jaccard ────────────────────────────────────────────────────

function jaccardSimilarity(queryTags: string[], poiTags: string[]): number {
  if (queryTags.length === 0) return 0;
  const set = new Set(poiTags);
  let intersection = 0;
  for (const t of queryTags) {
    if (set.has(t)) intersection++;
  }
  const union = new Set([...queryTags, ...poiTags]).size;
  return union > 0 ? intersection / union : 0;
}

// ── Hybrid Search ──────────────────────────────────────────────────

export interface HybridSearchParams {
  query: string;           // Natural language query
  tags: string[];          // Preference tags
  center: LatLng;          // Search center
  radiusKm: number;        // Max distance
  category?: string[];     // Category filter
  priceLevel?: number[];   // Price filter
  minRating?: number;      // Rating filter
  excludeIds?: string[];   // Excluded POI IDs
  excludeKeywords?: string[]; // Excluded keywords
  topK?: number;           // Results count (default 5)
}

export interface HybridSearchResult {
  poi: POI;
  scores: {
    semantic: number;   // 0-1, semantic similarity
    tag: number;        // 0-1, tag match
    geo: number;        // 0-1, proximity
    popularity: number; // 0-1, review count normalized
    total: number;      // 0-1, weighted sum
  };
}

export async function hybridSearch(params: HybridSearchParams): Promise<HybridSearchResult[]> {
  if (!initialized) await initRAG();

  const {
    query, tags, center, radiusKm,
    category, priceLevel, minRating,
    excludeIds = [], excludeKeywords = [],
    topK = 5,
  } = params;

  const allPois = loadPOIs();

  // Step 1: Semantic search via LanceDB
  const semanticResults = await searchSimilar(query, 30);
  const semanticMap = new Map(semanticResults.map((r) => [r.poi_id, r.similarity]));
  const maxSemantic = semanticResults[0]?.similarity || 1;

  // Step 2: Filter + Score
  const scored: HybridSearchResult[] = [];

  for (const poi of allPois) {
    // Hard filters
    if (excludeIds.includes(poi.id)) continue;
    if (excludeKeywords.length > 0) {
      const matchesKeyword = excludeKeywords.some(
        (kw) =>
          poi.name.includes(kw) ||
          poi.subcategory.includes(kw) ||
          poi.tags.some((t) => t.includes(kw)) ||
          poi.highlights.some((h) => h.includes(kw))
      );
      if (matchesKeyword) continue;
    }

    const dist = haversineDistance(center, poi.location);
    if (dist > radiusKm) continue;
    if (priceLevel && priceLevel.length > 0 && !priceLevel.includes(poi.price_level)) continue;
    if (minRating && poi.rating < minRating) continue;

    // Scores
    const semantic = (semanticMap.get(poi.id) || 0) / Math.max(maxSemantic, 0.001);
    const tag = jaccardSimilarity(tags, poi.tags);
    const geo = 1 - Math.min(dist / radiusKm, 1);
    const popularity = Math.min(poi.review_count / 20000, 1);

    // Soft category penalty: cross-category POIs multiplied by 0.8
    let categoryMultiplier = 1.0;
    if (category && category.length > 0 && !category.includes(poi.category)) {
      categoryMultiplier = 0.8;
    }

    // Weighted fusion — balanced for TF-IDF + tag + geo
    const total = (
      semantic * 0.40 +
      tag * 0.25 +
      geo * 0.20 +
      popularity * 0.15
    ) * categoryMultiplier;

    scored.push({
      poi,
      scores: { semantic, tag, geo, popularity, total },
    });
  }

  // Step 3: Sort by total score
  scored.sort((a, b) => b.scores.total - a.scores.total);

  // Step 4: MMR diversification (λ=0.7)
  if (scored.length > topK) {
    return mmrDiversify(scored, topK, 0.7);
  }

  return scored;
}

// ── MMR Diversification ────────────────────────────────────────────

function mmrDiversify(
  candidates: HybridSearchResult[],
  k: number,
  lambda: number
): HybridSearchResult[] {
  const selected: HybridSearchResult[] = [];
  const remaining = [...candidates];

  while (selected.length < k && remaining.length > 0) {
    let bestIdx = 0;
    let bestScore = -Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const relevance = remaining[i].scores.total;
      let maxRedundancy = 0;

      if (selected.length > 0) {
        for (const sel of selected) {
          const red = tagOverlap(remaining[i].poi.tags, sel.poi.tags);
          if (red > maxRedundancy) maxRedundancy = red;
        }
      }

      const mmr = lambda * relevance - (1 - lambda) * maxRedundancy;
      if (mmr > bestScore) {
        bestScore = mmr;
        bestIdx = i;
      }
    }

    selected.push(remaining[bestIdx]);
    remaining.splice(bestIdx, 1);
  }

  return selected;
}

function tagOverlap(a: string[], b: string[]): number {
  const setA = new Set(a);
  const setB = new Set(b);
  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection++;
  }
  const union = new Set([...a, ...b]).size;
  return union > 0 ? intersection / union : 0;
}

// ── Get POI by ID ──────────────────────────────────────────────────

export function getPOIById(id: string): POI | undefined {
  return loadPOIs().find((p) => p.id === id);
}

// ── Status ─────────────────────────────────────────────────────────

export function isRAGReady(): boolean {
  return initialized;
}
