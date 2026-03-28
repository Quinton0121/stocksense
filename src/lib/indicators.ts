// Technical Analysis calculations — pure TypeScript, no dependencies

export interface OHLCV {
  time: number; // unix timestamp
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface LinePoint { time: number; value: number }

// ─── EMA ───────────────────────────────────────────────────────────────────────
export function calcEMA(data: OHLCV[], period: number): LinePoint[] {
  if (data.length < period || period < 1) return [];
  const k = 2 / (period + 1);
  const result: LinePoint[] = [];
  let ema = data.slice(0, period).reduce((s, d) => s + d.close, 0) / period;
  if (!data[period - 1]) return [];
  result.push({ time: data[period - 1].time, value: ema });
  for (let i = period; i < data.length; i++) {
    ema = data[i].close * k + ema * (1 - k);
    result.push({ time: data[i].time, value: ema });
  }
  return result;
}

// ─── SMA ───────────────────────────────────────────────────────────────────────
export function calcSMA(data: OHLCV[], period: number): LinePoint[] {
  if (data.length < period || period < 1) return [];
  const result: LinePoint[] = [];
  for (let i = period - 1; i < data.length; i++) {
    const sum = data.slice(i - period + 1, i + 1).reduce((s, d) => s + d.close, 0);
    result.push({ time: data[i].time, value: sum / period });
  }
  return result;
}

// ─── RSI ───────────────────────────────────────────────────────────────────────
export function calcRSI(data: OHLCV[], period = 14): LinePoint[] {
  if (data.length < period + 1) return [];
  const result: LinePoint[] = [];
  const changes = data.slice(1).map((d, i) => d.close - data[i].close);

  let avgGain = changes.slice(0, period).filter(c => c > 0).reduce((s, c) => s + c, 0) / period;
  let avgLoss = changes.slice(0, period).filter(c => c < 0).reduce((s, c) => s + Math.abs(c), 0) / period;

  const rsi = (ag: number, al: number) => al === 0 ? 100 : 100 - 100 / (1 + ag / al);
  result.push({ time: data[period].time, value: rsi(avgGain, avgLoss) });

  for (let i = period; i < changes.length; i++) {
    const gain = changes[i] > 0 ? changes[i] : 0;
    const loss = changes[i] < 0 ? Math.abs(changes[i]) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    result.push({ time: data[i + 1].time, value: rsi(avgGain, avgLoss) });
  }
  return result;
}

// ─── MACD ──────────────────────────────────────────────────────────────────────
export interface MACDPoint { time: number; macd: number; signal: number; histogram: number }

export function calcMACD(data: OHLCV[], fast = 12, slow = 26, signal = 9): MACDPoint[] {
  if (data.length < slow + signal) return [];
  const emaFast = calcEMA(data, fast);
  const emaSlow = calcEMA(data, slow);
  if (emaFast.length === 0 || emaSlow.length === 0) return [];

  // Align by time
  const slowTimes = new Set(emaSlow.map(d => d.time));
  const fastMap = new Map(emaFast.map(d => [d.time, d.value]));
  const slowMap = new Map(emaSlow.map(d => [d.time, d.value]));

  const macdLine: LinePoint[] = [];
  for (const t of slowTimes) {
    const f = fastMap.get(t);
    const s = slowMap.get(t);
    if (f !== undefined && s !== undefined) macdLine.push({ time: t, value: f - s });
  }
  macdLine.sort((a, b) => a.time - b.time);

  if (macdLine.length < signal) return [];

  // Signal line = EMA of MACD line
  const k = 2 / (signal + 1);
  let sig = macdLine.slice(0, signal).reduce((s, d) => s + d.value, 0) / signal;
  const result: MACDPoint[] = [];
  if (!macdLine[signal - 1]) return [];
  result.push({ time: macdLine[signal - 1].time, macd: macdLine[signal - 1].value, signal: sig, histogram: macdLine[signal - 1].value - sig });

  for (let i = signal; i < macdLine.length; i++) {
    sig = macdLine[i].value * k + sig * (1 - k);
    result.push({ time: macdLine[i].time, macd: macdLine[i].value, signal: sig, histogram: macdLine[i].value - sig });
  }
  return result;
}

// ─── Bollinger Bands ───────────────────────────────────────────────────────────
export interface BBPoint { time: number; upper: number; middle: number; lower: number }

export function calcBollingerBands(data: OHLCV[], period = 20, stdMultiplier = 2): BBPoint[] {
  if (data.length < period) return [];
  const result: BBPoint[] = [];
  for (let i = period - 1; i < data.length; i++) {
    const slice = data.slice(i - period + 1, i + 1).map(d => d.close);
    const mean = slice.reduce((s, v) => s + v, 0) / period;
    const variance = slice.reduce((s, v) => s + (v - mean) ** 2, 0) / period;
    const std = Math.sqrt(variance);
    result.push({ time: data[i].time, upper: mean + stdMultiplier * std, middle: mean, lower: mean - stdMultiplier * std });
  }
  return result;
}

// ─── Signal Detection ──────────────────────────────────────────────────────────
export type SignalType = 'oversold' | 'overbought' | 'golden_cross' | 'death_cross' | 'macd_bullish' | 'macd_bearish' | 'bb_squeeze';

export interface Signal {
  time: number;
  type: SignalType;
  price: number;
  label: string;
}

export function detectSignals(data: OHLCV[]): Signal[] {
  const signals: Signal[] = [];
  if (data.length < 50) return signals;

  const rsi = calcRSI(data);
  const ema20 = calcEMA(data, 20);
  const ema50 = calcEMA(data, 50);
  const macd = calcMACD(data);

  // RSI signals
  for (let i = 1; i < rsi.length; i++) {
    if (rsi[i - 1].value > 30 && rsi[i].value <= 30) {
      const bar = data.find(d => d.time === rsi[i].time);
      if (bar) signals.push({ time: rsi[i].time, type: 'oversold', price: bar.low, label: 'Oversold' });
    }
    if (rsi[i - 1].value < 70 && rsi[i].value >= 70) {
      const bar = data.find(d => d.time === rsi[i].time);
      if (bar) signals.push({ time: rsi[i].time, type: 'overbought', price: bar.high, label: 'Overbought' });
    }
  }

  // EMA cross signals
  const e20Map = new Map(ema20.map(d => [d.time, d.value]));
  for (let i = 1; i < ema50.length; i++) {
    const t = ema50[i].time; const tPrev = ema50[i - 1].time;
    const e20 = e20Map.get(t); const e20Prev = e20Map.get(tPrev);
    if (!e20 || !e20Prev) continue;
    if (e20Prev <= ema50[i - 1].value && e20 > ema50[i].value) {
      const bar = data.find(d => d.time === t);
      if (bar) signals.push({ time: t, type: 'golden_cross', price: bar.close, label: '🌟 Golden Cross' });
    }
    if (e20Prev >= ema50[i - 1].value && e20 < ema50[i].value) {
      const bar = data.find(d => d.time === t);
      if (bar) signals.push({ time: t, type: 'death_cross', price: bar.close, label: '☠️ Death Cross' });
    }
  }

  // MACD crossovers
  for (let i = 1; i < macd.length; i++) {
    if (macd[i - 1].histogram < 0 && macd[i].histogram >= 0) {
      const bar = data.find(d => d.time === macd[i].time);
      if (bar) signals.push({ time: macd[i].time, type: 'macd_bullish', price: bar.close, label: 'MACD ↑' });
    }
    if (macd[i - 1].histogram > 0 && macd[i].histogram <= 0) {
      const bar = data.find(d => d.time === macd[i].time);
      if (bar) signals.push({ time: macd[i].time, type: 'macd_bearish', price: bar.close, label: 'MACD ↓' });
    }
  }

  return signals;
}

// ─── Custom Expression ───────────────────────────────────────────────────────
export function calcCustomExpression(data: OHLCV[], expression: string): LinePoint[] {
  if (data.length === 0 || !expression.trim()) return [];
  
  // Basic security/sanitization: only allow math, numbers, and OHLCV keywords
  const validExpression = expression.toLowerCase()
    .replace(/\b(open|high|low|close|volume)\b/g, 'v.$0')
    .replace(/[^-+*/().0-9v. \t]/g, '');

  const result: LinePoint[] = [];
  try {
    // Create a function once for performance
    const evaluator = new Function('v', `return ${validExpression};`);
    
    for (const bar of data) {
      try {
        const val = evaluator(bar);
        if (typeof val === 'number' && !isNaN(val)) {
          result.push({ time: bar.time, value: val });
        }
      } catch {
        // Skip bars that fail (e.g. division by zero)
      }
    }
  } catch (e) {
    console.error("Invalid custom expression:", e);
  }
  return result;
}

// ─── Current indicator summary (for Gemini context) ───────────────────────────
export function getIndicatorSummary(data: OHLCV[]) {
  if (data.length < 50) return null; // Increased buffer for safety
  const rsi = calcRSI(data);
  const ema20 = calcEMA(data, 20);
  const ema50 = calcEMA(data, 50);
  const macd = calcMACD(data);
  const bb = calcBollingerBands(data);

  const lastRSI = rsi[rsi.length - 1]?.value;
  const lastEMA20 = ema20[ema20.length - 1]?.value;
  const lastEMA50 = ema50[ema50.length - 1]?.value;
  const lastMACD = macd[macd.length - 1];
  const lastBB = bb[bb.length - 1];
  const lastClose = data[data.length - 1]?.close;

  let macdSignal = 'neutral';
  if (lastMACD) {
    if (lastMACD.histogram > 0 && macd[macd.length - 2]?.histogram < 0) macdSignal = 'bullish_cross';
    else if (lastMACD.histogram < 0 && macd[macd.length - 2]?.histogram > 0) macdSignal = 'bearish_cross';
    else if (lastMACD.histogram > 0) macdSignal = 'bullish';
    else if (lastMACD.histogram < 0) macdSignal = 'bearish';
  }

  let bbPosition = 'middle';
  if (lastBB && lastClose) {
    if (lastClose > lastBB.upper) bbPosition = 'above_upper';
    else if (lastClose < lastBB.lower) bbPosition = 'below_lower';
    else if (lastClose > lastBB.middle) bbPosition = 'upper_half';
    else bbPosition = 'lower_half';
  }

  return {
    rsi: lastRSI ? Math.round(lastRSI * 10) / 10 : null,
    rsiSignal: lastRSI ? (lastRSI < 30 ? 'oversold' : lastRSI > 70 ? 'overbought' : 'neutral') : null,
    ema20aboveEMA50: lastEMA20 && lastEMA50 ? lastEMA20 > lastEMA50 : null,
    priceVsEMA20: lastEMA20 && lastClose ? ((lastClose - lastEMA20) / lastEMA20 * 100).toFixed(1) + '%' : null,
    macdSignal,
    bbPosition,
  };
}
