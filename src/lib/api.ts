// Yahoo Finance proxy — fetches OHLCV data via yfinance-compatible endpoint
// In production this goes through the Cloudflare Worker proxy.
// In dev we call the Worker or fall back to a CORS proxy.

import type { OHLCV } from './indicators';

const WORKER_URL = (globalThis as any).process?.env?.VITE_WORKER_URL || 'http://localhost:8787';
// Use import.meta.env if available (Vite), otherwise fallback to process.env (Node)
const getWorkerUrl = () => {
  try {
    return import.meta.env.VITE_WORKER_URL || WORKER_URL;
  } catch {
    return WORKER_URL;
  }
};

const FINAL_WORKER_URL = getWorkerUrl();

// ─── Intervals mapping ─────────────────────────────────────────────────────────
const TIMEFRAME_MAP: Record<string, { interval: string; range: string }> = {
  '1D': { interval: '5m',  range: '1d' },
  '1W': { interval: '60m', range: '5d' },
  '1M': { interval: '1d',  range: '1mo' },
  '3M': { interval: '1d',  range: '3mo' },
  '1Y': { interval: '1d',  range: '1y' },
  '5Y': { interval: '1mo', range: '5y' },
};

// ─── OHLCV ────────────────────────────────────────────────────────────────────
export async function fetchOHLCV(ticker: string, timeframe: string): Promise<OHLCV[]> {
  const tf = TIMEFRAME_MAP[timeframe] || TIMEFRAME_MAP['3M'];
  const res = await fetch(`${FINAL_WORKER_URL}/ohlcv?ticker=${ticker}&interval=${tf.interval}&range=${tf.range}`);
  if (!res.ok) throw new Error(`OHLCV fetch failed: ${res.status}`);
  const data = await res.json() as OHLCV[];
  return data.sort((a, b) => a.time - b.time);
}

// ─── Quote ────────────────────────────────────────────────────────────────────
export interface Quote {
  ticker: string;
  price: number;
  change: number;
  changePct: number;
  volume: number;
  name: string;
  marketCap?: number;
  peRatio?: number;
}

export async function fetchQuote(ticker: string): Promise<Quote> {
  const res = await fetch(`${FINAL_WORKER_URL}/quote?ticker=${ticker}`);
  if (!res.ok) throw new Error(`Quote fetch failed: ${res.status}`);
  return res.json();
}

// ─── Search ───────────────────────────────────────────────────────────────────
export interface SearchResult {
  ticker: string;
  name: string;
  exchange: string;
  type: string;
}

export async function searchTickers(query: string): Promise<SearchResult[]> {
  if (!query || query.length < 1) return [];
  const res = await fetch(`${FINAL_WORKER_URL}/search?q=${encodeURIComponent(query)}`);
  if (!res.ok) return [];
  return res.json();
}

// ─── News ─────────────────────────────────────────────────────────────────────
export interface NewsItem {
  headline: string;
  source: string;
  datetime: string;
  url: string;
  sentiment?: 'positive' | 'negative' | 'neutral';
  summary?: string;
}

export async function fetchNews(ticker: string): Promise<NewsItem[]> {
  const res = await fetch(`${FINAL_WORKER_URL}/news?ticker=${ticker}`);
  if (!res.ok) return [];
  return res.json();
}

// ─── Screener ─────────────────────────────────────────────────────────────────
export interface ScreenerFilters {
  rsiMin?: number;
  rsiMax?: number;
  changeMin?: number;
  changeMax?: number;
  volumeMin?: number;
}

export interface ScreenerResult {
  ticker: string;
  name: string;
  price: number;
  change: number;
  changePct: number;
  volume: number;
  rsi?: number;
  marketCap?: number;
  sector?: string;
}

export async function runScreener(filters: ScreenerFilters): Promise<ScreenerResult[]> {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([k, v]) => v !== undefined && params.set(k, String(v)));
  const res = await fetch(`${FINAL_WORKER_URL}/screener?${params}`);
  if (!res.ok) return [];
  return res.json();
}

// ─── Macro data ───────────────────────────────────────────────────────────────
export interface MacroItem {
  key: string;
  label: string;
  value: number;
  change: number;
  changePct: number;
}

export async function fetchMacro(): Promise<MacroItem[]> {
  const res = await fetch(`${FINAL_WORKER_URL}/macro`);
  if (!res.ok) return [];
  return res.json();
}

// ─── Gemini chat ──────────────────────────────────────────────────────────────
export async function callGemini(payload: {
  systemInstruction: string;
  context: string;
  userMessage: string;
  history: Array<{ role: 'user' | 'model'; content: string }>;
  teachingMode: boolean;
}): Promise<string> {
  const res = await fetch(`${FINAL_WORKER_URL}/gemini`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Gemini API error: ${err}`);
  }
  const data = await res.json() as { response: string };
  return data.response;
}

// ─── AI Strategy Agent ───────────────────────────────────────────────────────
export interface StrategyDecision {
  action: 'BUY' | 'SELL' | 'HOLD';
  confidence: number;
  rationale: string;
  tp?: number;
  sl?: number;
}

export async function callAiStrategy(payload: {
  systemInstruction: string;
  context: string;
  userMessage: string;
}): Promise<StrategyDecision> {
  const res = await fetch(`${FINAL_WORKER_URL}/gemini`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      history: [],
      teachingMode: false,
    }),
  });
  
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`AI Strategy API error: ${err}`);
  }
  
  const data = await res.json() as { response: string };
  try {
    const cleaned = data.response.replace(/```json/g, '').replace(/```/g, '').trim();
    return JSON.parse(cleaned) as StrategyDecision;
  } catch (e) {
    console.error("Failed to parse AI Strategy decision:", data.response);
    throw new Error("Invalid AI Strategy response format");
  }
}
