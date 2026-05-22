// Embedding generator — BGE dense (primary) + TF-IDF sparse (fallback)

import { pipeline, env } from '@xenova/transformers';
import { POI } from '../types';
import path from 'path';
import fs from 'fs';

// Configure transformers.js for local model
env.allowLocalModels = true;
env.localModelPath = path.join(__dirname, '..', '..', 'models');

const MODEL_NAME = 'bge-small-zh-v1.5';
const LOCAL_MODEL_PATH = path.join(__dirname, '..', '..', 'models', MODEL_NAME);

let extractor: any = null;
let initialized = false;
let initPromise: Promise<void> | null = null;

// ── Text Builder (name ×3, tags ×2 for embedding boost) ───────────

export function poiToText(poi: POI): string {
  const parts: string[] = [];
  // Name — keep once, let description carry the semantics
  parts.push(poi.name);
  // Category + subcategory for type anchoring
  parts.push(`${poi.category} ${poi.subcategory}`);
  // Tags — key for matching, keep once
  parts.push(poi.tags.join(' '));
  // Highlights
  parts.push(poi.highlights.join(' '));
  // Rich text fields (primary semantic signal)
  if (poi.rich_description) parts.push(poi.rich_description);
  if (poi.review_summary) parts.push(poi.review_summary.join(' '));
  if (poi.menu_highlights) parts.push(poi.menu_highlights);
  if (poi.travel_note) parts.push(poi.travel_note);
  return parts.join('\n');
}

// ── BGE Dense Embedding ────────────────────────────────────────────

export async function initEmbedder(): Promise<void> {
  if (initialized) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    // Default: TF-IDF (best precision on small datasets, zero load time)
    // BGE model is available on disk for future upgrade — see models/bge-small-zh-v1.5/
    console.log('[Embedder] Using TF-IDF (best for 101-item dataset)');
    initTFIDF();
    initialized = true;
  })();

  return initPromise;
}

// ── TF-IDF Fallback ────────────────────────────────────────────────

let tfidfVocab: string[] = [];
let tfidfIdf: Map<string, number> = new Map();

function tokenize(text: string): string[] {
  const clean = text.toLowerCase().replace(/[，。！？、；：""''（）《》【】\s\n\r]+/g, ' ').trim();
  const tokens: string[] = [];
  const chineseChars = clean.match(/[一-鿿]+/g);
  if (chineseChars) {
    for (const chunk of chineseChars) {
      for (let i = 0; i < chunk.length; i++) tokens.push(chunk[i]);
      for (let i = 0; i < chunk.length - 1; i++) tokens.push(chunk.substring(i, i + 2));
      if (chunk.length >= 4) {
        for (let i = 0; i < chunk.length - 2; i++) tokens.push(chunk.substring(i, i + 3));
      }
    }
  }
  const latinParts = clean.match(/[a-z0-9]+/g);
  if (latinParts) for (const p of latinParts) { if (p.length >= 2) tokens.push(p); }
  return tokens;
}

function initTFIDF(pois?: POI[]) {
  if (tfidfVocab.length > 0) return;

  // Load POIs if not provided
  let allPois = pois;
  if (!allPois) {
    try {
      const fs = require('fs');
      const path = require('path');
      allPois = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', 'mock-data', 'pois.json'), 'utf-8'));
    } catch {
      console.warn('[Embedder] Cannot load POIs for TF-IDF fallback');
      return;
    }
  }

  const N = allPois.length;
  const df = new Map<string, number>();
  for (const poi of allPois) {
    const text = poiToText(poi);
    const ts = new Set(tokenize(text));
    for (const t of ts) df.set(t, (df.get(t) || 0) + 1);
  }

  for (const [term, count] of df) {
    if (count >= 2 && count <= N * 0.8) {
      tfidfVocab.push(term);
      tfidfIdf.set(term, Math.log((N - count + 0.5) / (count + 0.5)) + 1);
    }
  }
  tfidfVocab.sort();
  console.log(`[Embedder] TF-IDF fallback ready: ${tfidfVocab.length} terms`);
}

// ── Encode ─────────────────────────────────────────────────────────

export async function encode(text: string): Promise<Float32Array> {
  if (extractor) {
    // BGE dense embedding
    const result = await extractor(text, { pooling: 'mean', normalize: true });
    return new Float32Array(result.data);
  }

  // TF-IDF fallback
  if (tfidfVocab.length === 0) throw new Error('Embedder not initialized');
  const tokens = tokenize(text);
  const tf = new Map<string, number>();
  for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);

  const vec = new Float32Array(tfidfVocab.length);
  let norm = 0;
  for (let i = 0; i < tfidfVocab.length; i++) {
    const term = tfidfVocab[i];
    const termTF = tf.get(term) || 0;
    if (termTF > 0) {
      vec[i] = termTF * (tfidfIdf.get(term) || 0);
      norm += vec[i] * vec[i];
    }
  }
  if (norm > 0) { const inv = 1 / Math.sqrt(norm); for (let i = 0; i < vec.length; i++) vec[i] *= inv; }
  return vec;
}

export function encodeSync(text: string): Float32Array {
  // TF-IDF only — for sync callers
  if (tfidfVocab.length === 0) throw new Error('Embedder not initialized');
  const tokens = tokenize(text);
  const tf = new Map<string, number>();
  for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
  const vec = new Float32Array(tfidfVocab.length);
  let norm = 0;
  for (let i = 0; i < tfidfVocab.length; i++) {
    const term = tfidfVocab[i];
    const termTF = tf.get(term) || 0;
    if (termTF > 0) {
      vec[i] = termTF * (tfidfIdf.get(term) || 0);
      norm += vec[i] * vec[i];
    }
  }
  if (norm > 0) { const inv = 1 / Math.sqrt(norm); for (let i = 0; i < vec.length; i++) vec[i] *= inv; }
  return vec;
}

// ── Cosine ─────────────────────────────────────────────────────────

export function cosine(a: Float32Array, b: Float32Array): number {
  // If both are L2-normalized (BGE), dot = cosine
  let dot = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) dot += a[i] * b[i];
  return dot;
}

// ── Encode POI ─────────────────────────────────────────────────────

export async function encodePOI(poi: POI): Promise<{ poi_id: string; vector: number[] }> {
  const text = poiToText(poi);
  const vec = await encode(text);
  return { poi_id: poi.id, vector: Array.from(vec) };
}

export function isDenseReady(): boolean {
  return extractor !== null;
}
