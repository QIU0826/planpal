import fs from 'fs';
import path from 'path';

// Simple LLM client — wraps DeepSeek V4 API (OpenAI-compatible)
const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY || 'sk-placeholder';
const DEEPSEEK_BASE_URL = process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com';

interface LLMCallOptions {
  temperature?: number;
  max_tokens?: number;
  response_format?: { type: 'json_object' };
}

export async function callLLM(
  systemPrompt: string,
  userMessage: string,
  options: LLMCallOptions = {}
): Promise<string> {
  const { temperature = 0.2, max_tokens = 4096, response_format } = options;

  const body: any = {
    model: 'deepseek-chat',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userMessage },
    ],
    temperature,
    max_tokens,
    stream: false,
  };

  if (response_format) {
    body.response_format = response_format;
  }

  const res = await fetch(`${DEEPSEEK_BASE_URL}/v1/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${DEEPSEEK_API_KEY}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`DeepSeek API error ${res.status}: ${errText}`);
  }

  const json: any = await res.json();
  return json.choices?.[0]?.message?.content || '';
}

export function loadPrompt(name: string): string {
  return fs.readFileSync(path.join(__dirname, 'prompts', `${name}.txt`), 'utf-8');
}

export function sanitizeJSON(raw: string): string {
  let cleaned = raw.trim();
  // Remove markdown code fences
  cleaned = cleaned.replace(/^```(?:json)?\s*\n?/i, '').replace(/\n?```$/i, '');
  // Remove BOM
  cleaned = cleaned.replace(/^﻿/, '');
  // Remove control characters (except \n, \r, \t)
  cleaned = cleaned.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  return cleaned.trim();
}
