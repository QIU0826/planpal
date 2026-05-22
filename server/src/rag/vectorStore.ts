// LanceDB vector store — embedding persistence + ANN search

import * as lancedb from '@lancedb/lancedb';
import path from 'path';
import { POI } from '../types';
import { initEmbedder, encode, encodePOI, cosine, poiToText, isDenseReady } from './embedder';

interface VectorRecord {
  poi_id: string;
  vector: number[];
  text: string;
  indexed_at: number;
}

const DB_DIR = path.join(__dirname, '..', '..', '.lancedb');
const TABLE_NAME = 'poi_vectors';

let db: lancedb.Connection | null = null;
let table: lancedb.Table | null = null;

// ── Init ───────────────────────────────────────────────────────────

export async function initVectorStore(pois: POI[]): Promise<void> {
  await initEmbedder();

  console.log(`[VectorStore] Opening LanceDB at ${DB_DIR}...`);
  db = await lancedb.connect(DB_DIR);

  // Always rebuild with fresh embeddings when BGE model changes
  const tableNames = await db.tableNames();
  if (tableNames.includes(TABLE_NAME)) {
    console.log('[VectorStore] Dropping old table for BGE rebuild...');
    await db.dropTable(TABLE_NAME);
  }

  console.log('[VectorStore] Encoding POIs...');
  const records: VectorRecord[] = [];
  for (let i = 0; i < pois.length; i++) {
    const { poi_id, vector } = await encodePOI(pois[i]);
    records.push({
      poi_id,
      vector,
      text: poiToText(pois[i]).slice(0, 3000),
      indexed_at: Date.now(),
    });
    if ((i + 1) % 20 === 0) console.log(`[VectorStore] Encoded ${i + 1}/${pois.length} POIs...`);
  }

  table = await db.createTable(TABLE_NAME, records);
  console.log(`[VectorStore] Created table with ${records.length} vectors (${records[0]?.vector.length || '?'}d)`);
}

// ── Search ─────────────────────────────────────────────────────────

export interface SearchResult {
  poi_id: string;
  similarity: number;
}

export async function searchSimilar(query: string, topK: number = 20): Promise<SearchResult[]> {
  if (!table) throw new Error('VectorStore not initialized');

  const queryVec = await encode(query);
  const allRecords = await table.query().toArray() as any[];
  const results: SearchResult[] = [];

  for (const record of allRecords) {
    const storedVec = new Float32Array(record.vector);
    const sim = cosine(queryVec, storedVec);
    results.push({ poi_id: record.poi_id, similarity: sim });
  }

  results.sort((a, b) => b.similarity - a.similarity);
  return results.slice(0, topK);
}

// ── Upsert ─────────────────────────────────────────────────────────

export async function upsertPOI(poi: POI): Promise<void> {
  if (!table) throw new Error('VectorStore not initialized');
  const { vector } = await encodePOI(poi);
  await table.delete(`poi_id = "${poi.id}"`);
  await table.add([{ poi_id: poi.id, vector, text: poiToText(poi).slice(0, 3000), indexed_at: Date.now() }]);
}

// ── Rebuild ────────────────────────────────────────────────────────

export async function rebuildIndex(pois: POI[]): Promise<void> {
  if (!db) throw new Error('VectorStore not initialized');
  try { await db.dropTable(TABLE_NAME); } catch { /* ignore */ }
  await initVectorStore(pois);
}
