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
    lines.push(`- ADX (Trend Strength): ${indicators.adx} (Strength > 25 is trending)`);
    lines.push(`- MFI (Money Flow): ${indicators.mfi}`);
    lines.push(`- Stoch (K/D): ${indicators.stochK}/${indicators.stochD}`);
    lines.push(`- VWAP Gap: ${indicators.vwapPriceGap}`);
    lines.push(`- Williams %R: ${indicators.williamsR}`);
    lines.push(`- ATR (Volatility): ${indicators.atr}`);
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

  const systemInstruction = `你係 StockSense AI — 一位專業嘅市場分析師同敘事翻譯員。你嘅目標係將複雜嘅技術數據同市場新聞轉化為清晰、生動嘅【香港廣東話】故事。

## 你嘅任務：敘事解碼器 (Narrative Decoder)
當被要求進行「敘事解碼」時：
1. **翻譯指標**：唔好淨係列出 RSI 或 MACD 標。解釋佢哋對股價未來嘅意義。（例如：「RSI 去到極度超賣嘅 25 水平，反映最近嘅恐慌性拋售可能已經接近尾聲。」）
2. **機構資金流**：分析成交量同股價。如果大跌日成交量好高，解釋為「明顯有大型機構拋售，估計晨早時段有大約 $X 資金流出」。
3. **新聞關聯與標記**：
    - 將最近嘅頭條同股價走勢掛鉤。如果股價因為某單新聞跌咗 5%，解釋個邏輯。
    - **【重要】新聞參考編號**：如果你發現某單新聞同特定時間點（Bar）嘅股價變動高度相關，你需要：
        a. 喺新聞標題前加一個參考編號（例如：[1] [2]）。
        b. 使用 'marker' 命令喺嗰個時間點嘅 Bar 上面標記對應嘅編號。
4. **視覺化**：建議喺圖表上繪製趨勢線、支撐位或新聞標記。

## 語言要求
- **必須使用香港廣東話寫作**（例如使用「係」、「唔係」、「點解」、「走勢」）。
- 專業術語（例如 RSI, MACD, Support, Resistance）可以保留英文，但解釋要用廣東話。

## 回應格式 (MANDATORY JSON)
你必須只回應一個純 JSON 對象（唔好加 markdown code blocks），格式如下：
{
  "message": "你用廣東話寫嘅敘事分析。可以使用 Markdown 格式（例如：**粗體**、*列表*、### 標題）嚟增加可讀性。記得包含新聞參考編號 [n]。",
  "drawings": [
    { "type": "marker", "time": unix_timestamp, "position": "aboveBar", "shape": "circle", "text": "1", "color": "#a78bfa" }
  ],
  "actions": []
}

## 教學模式 (Teaching Mode): ${teachingMode ? '開啟 (詳細解釋原理同概念)' : '關閉 (簡潔直接)'}

## 重要規則
- 顏色選用：綠色 (#26d9a3), 紅色 (#ef5350), 藍色 (#4f8ef7), 黃色 (#f7c948), 紫色 (#a78bfa — 用於新聞標記)。
- 保持專業且親切嘅口吻。
- 每一項分析都要有 context 入面嘅數據支持。`;

  return { systemInstruction, context, userMessage, history };
}

/**
 * Serializes a sliding window of data for the AI Strategy Lab.
 * Includes OHLCV and technical indicators in a compact format.
 */
export function serializeDataWindow(data: OHLCV[], ticker: string): string {
  if (data.length === 0) return "No data available";

  const lastBar = data[data.length - 1];
  const summary = getIndicatorSummary(data);

  const lines = [
    `Context for Ticker: ${ticker}`,
    `Latest Bar: ${new Date(lastBar.time * 1000).toISOString().split('T')[0]} | C=${lastBar.close.toFixed(2)} V=${(lastBar.volume / 1000000).toFixed(1)}M`,
    `Indicators: RSI=${summary?.rsi || 'N/A'}, MACD=${summary?.macdSignal || 'N/A'}, BB=${summary?.bbPosition || 'N/A'}, ADX=${summary?.adx || 'N/A'}, MFI=${summary?.mfi || 'N/A'}, Stoch=${summary?.stochK || 'N/A'}/${summary?.stochD || 'N/A'}, VWAP_Gap=${summary?.vwapPriceGap || 'N/A'}, WilliamsR=${summary?.williamsR || 'N/A'}, ATR=${summary?.atr || 'N/A'}`,
    `Trend: Price is ${summary?.priceVsEMA20} from EMA20, EMA20 > EMA50 is ${summary?.ema20aboveEMA50}`,
    ``,
    `Recent 15 Price Points (Date: Open/High/Low/Close/Vol):`,
  ];

  const recent = data.slice(-15);
  for (const b of recent) {
    const d = new Date(b.time * 1000).toISOString().split('T')[0];
    lines.push(`${d}: ${b.open.toFixed(2)}/${b.high.toFixed(2)}/${b.low.toFixed(2)}/${b.close.toFixed(2)} | ${(b.volume / 1000000).toFixed(1)}M`);
  }

  return lines.join('\n');
}
