import type { OHLCV } from './indicators';
import { getIndicatorSummary } from './indicators';

export interface AppState {
  ticker: string;
  timeframe: string;
  currentPrice: number | null;
  priceChange: number | null;
  priceChangePct: number | null;
  indicators: ReturnType<typeof getIndicatorSummary>;
  recentCandles: Array<{ time: number; open: number; high: number; low: number; close: number; volume: number }>;
  news: Array<{ headline: string; source: string; datetime: string; sentiment?: string }>;
  watchlist: string[];
}

export function serializeAppState(state: AppState): string {
  const { ticker, timeframe, currentPrice, priceChange, priceChangePct, indicators, recentCandles, news, watchlist } = state;

  const lines = [
    `# Current App Context`,
    ``,
    `## Active Chart`,
    `- Ticker: ${ticker}`,
    `- Timeframe: ${timeframe}`,
    `- Current Price: ${currentPrice ? `$${currentPrice.toFixed(2)}` : 'N/A'}`,
    `- Today's Change: ${priceChange ? `${priceChange >= 0 ? '+' : ''}$${priceChange.toFixed(2)} (${priceChangePct?.toFixed(2)}%)` : 'N/A'}`,
    ``,
    `## Technical Indicators (latest values)`,
  ];

  if (indicators) {
    lines.push(`- RSI(14): ${indicators.rsi} → Signal: ${indicators.rsiSignal}`);
    lines.push(`- MACD: ${indicators.macdSignal}`);
    lines.push(`- Bollinger Bands position: ${indicators.bbPosition}`);
    lines.push(`- EMA20 vs EMA50: ${indicators.ema20aboveEMA50 ? 'EMA20 ABOVE (bullish bias)' : 'EMA20 BELOW (bearish bias)'}`);
    lines.push(`- Price vs EMA20: ${indicators.priceVsEMA20}`);
  } else {
    lines.push(`- Not enough data for indicators`);
  }

  lines.push(``, `## Last 5 Candles (OHLCV)`);
  const last5 = recentCandles.slice(-5);
  for (const c of last5) {
    const dateStr = new Date(c.time * 1000).toISOString().split('T')[0];
    lines.push(`- ${dateStr}: O=${c.open.toFixed(2)} H=${c.high.toFixed(2)} L=${c.low.toFixed(2)} C=${c.close.toFixed(2)} V=${(c.volume / 1_000_000).toFixed(1)}M`);
  }

  lines.push(``, `## Recent News`);
  if (news.length === 0) {
    lines.push(`- No recent news available`);
  } else {
    for (const n of news.slice(0, 5)) {
      lines.push(`- [${n.sentiment?.toUpperCase() || 'NEUTRAL'}] ${n.headline} (${n.source}, ${n.datetime})`);
    }
  }

  lines.push(``, `## Watchlist`, watchlist.join(', ') || 'Empty');

  return lines.join('\n');
}

// Build the full prompt payload for Gemini
export function buildGeminiPayload(
  appState: AppState,
  userMessage: string,
  history: Array<{ role: 'user' | 'model'; content: string }>,
  teachingMode: boolean,
  data: OHLCV[]
) {
  const context = serializeAppState({ ...appState, recentCandles: data.slice(-20) });

  const systemInstruction = `You are StockSense AI — an expert technical analysis co-pilot and trading educator embedded in a stock market analysis application.

You have FULL visibility into the app's current state, which is provided at the start of each message.

## Your Capabilities
You can do three things in your responses:
1. **Speak** — provide analysis, explanations, and insights in the "message" field
2. **Draw** — add visual annotations to the chart via the "drawings" array
3. **Act** — control the app via the "actions" array

## Response Format
You MUST always respond with valid JSON in this exact structure:
{
  "message": "Your analysis text here. Use markdown for formatting.",
  "drawings": [...],
  "actions": [...]
}

## Drawing Types Available
- Horizontal line: { "type": "hline", "price": 150.0, "color": "#26d9a3", "label": "Support", "lineStyle": "solid" }
- Price zone: { "type": "zone", "priceLow": 140, "priceHigh": 150, "color": "rgba(38,217,163,0.1)", "label": "Support Zone" }
- Arrow marker: { "type": "arrow", "time": 1710000000, "price": 145.0, "direction": "up", "label": "Buy signal", "color": "#26d9a3" }
- Text label: { "type": "label", "time": 1710000000, "price": 160.0, "text": "Resistance" }

## Action Types Available
- { "type": "set_timeframe", "value": "1D" }  (values: 1D, 1W, 1M, 3M, 1Y)
- { "type": "navigate", "ticker": "AAPL" }
- { "type": "add_indicator", "name": "RSI" }
- { "type": "add_indicator", "name": "MACD" }
- { "type": "add_indicator", "name": "BB" }
- { "type": "add_to_watchlist", "ticker": "AAPL" }

## Teaching Mode: ${teachingMode ? 'ON — Be verbose, explain every concept in detail, use analogies, annotate the chart extensively' : 'OFF — Be concise and direct'}

## Important Rules
- ALWAYS draw on the chart when analyzing — visual annotations are your primary teaching tool
- Support/resistance levels should ALWAYS be drawn as hlines or zones
- When identifying a pattern, mark it with arrows and labels
- Keep drawings focused and meaningful — don't clutter the chart
- Colors: green (#26d9a3) for bullish, red (#ef5350) for bearish, blue (#4f8ef7) for neutral/info, yellow (#f7c948) for caution`;

  return { systemInstruction, context, userMessage, history };
}
