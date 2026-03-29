import fs from 'fs';
import path from 'path';
import { fetchOHLCV, fetchNews } from '../lib/api';
import { getIndicatorSummary } from '../lib/indicators';
import { serializeDataWindow } from '../lib/serializer';

const TICKERS = ['NVDA', 'AAPL', 'TSLA', 'SPY'];
const LOOKBACK_WINDOW = 60; // Increased context for indicator warm-up (EMA50 needs 50+ bars)
const LOOKAHEAD_WINDOW = 5;  // days to check if the trade was successful
const OUTPUT_FILE = path.join(process.cwd(), 'dataset.jsonl');

async function main() {
  console.log("🚀 Starting Training Data Generation (with 60-bar padding)...");
  const dataset: any[] = [];

  for (const ticker of TICKERS) {
    try {
      console.log(`\nAnalyzing ${ticker}...`);
      // Fetch 1 year of history to ensure we have enough data points
      const ohlcv = await fetchOHLCV(ticker, '1Y'); 
      const news = await fetchNews(ticker);

      if (ohlcv.length < LOOKBACK_WINDOW + LOOKAHEAD_WINDOW) {
        console.warn(`[!] Skipping ${ticker}: Not enough data (${ohlcv.length} bars)`);
        continue;
      }

      for (let i = LOOKBACK_WINDOW; i < ohlcv.length - LOOKAHEAD_WINDOW; i += 5) {
        const history = ohlcv.slice(i - LOOKBACK_WINDOW, i);
        const future = ohlcv.slice(i, i + LOOKAHEAD_WINDOW);
        const currentBar = ohlcv[i];

        const summary = getIndicatorSummary(history);
        const maxFutureHigh = Math.max(...future.map(f => f.high));
        const minFutureLow = Math.min(...future.map(f => f.low));
        const currentClose = currentBar.close;

        // Simple sentiment check
        const activeNews = news.filter(n => {
          const newsDate = new Date(n.datetime).getTime() / 1000;
          return newsDate >= currentBar.time - 86400 && newsDate <= currentBar.time;
        });

        let label = 'HOLD';
        let rationale = '恆行整固，未見明顯趨勢。 (Consolidating, no clear trend)';
        let tp = 0;
        let sl = 0;

        const SYSTEM_PROMPT = `你係 StockSense AI — 一位專業嘅市場分析師。你嘅目標係將複雜嘅技術數據同市場新聞轉化為清晰、生動嘅【香港廣東話】故事，並給出精確嘅交易建議。分析時必須參考所有提供嘅指標（RSI, MACD, ADX, MFI, VWAP, WilliamsR, ATR）。`;

        // Strategy upgrade: Look for confluence
        const isOversold = summary && summary.rsi !== null && summary.rsi < 35;
        const isStrongTrend = summary && summary.adx !== null && summary.adx > 25;
        const isBullishMFI = summary && summary.mfi !== null && summary.mfi > 20 && summary.mfi < 40;

        if (isOversold && isBullishMFI) {
          const recoveryPrice = currentClose * 1.03;
          if (maxFutureHigh >= recoveryPrice) {
            label = 'BUY';
            const newsContext = activeNews.length > 0 ? ` 配合新聞 [${activeNews[0].headline}]，市場氣氛轉好。` : '';
            const trendContext = isStrongTrend ? "當前趨勢轉強 (ADX > 25)，" : "目前雖然仲係橫行，但";
            rationale = `RSI (${summary?.rsi}) 進入超賣區，且 MFI (${summary?.mfi}) 顯示資金開始流入。${trendContext}${newsContext}預期股價會出現 3% 以上嘅反彈。`;
            tp = recoveryPrice;
            sl = currentClose * 0.97;
          }
        }

        // Pattern 2: Breakdown Avoidance
        if (summary && summary.rsi !== null && summary.rsi > 70) {
          const dropPrice = currentClose * 0.95;
          if (minFutureLow <= dropPrice) {
            label = 'SELL';
            rationale = `RSI (${summary.rsi}) 處於超買區，升勢過急。隨後股價回吐超過 5%，應該及時止賺或避開。`;
            tp = currentClose * 0.93;
            sl = currentClose * 1.02;
          }
        }

        const context = serializeDataWindow(history, ticker);
        
        dataset.push({
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: context },
            { role: "model", content: JSON.stringify({
              action: label,
              confidence: 0.8,
              rationale,
              tp,
              sl
            }) }
          ]
        });
      }

    } catch (err) {
      console.error(`[!] Error processing ${ticker}:`, err);
    }
  }

  // 5. Save as JSONL (Google AI Studio format)
  const jsonl = dataset.map(d => JSON.stringify(d)).join('\n');
  fs.writeFileSync(OUTPUT_FILE, jsonl);
  console.log(`\n✅ Finished! Generated ${dataset.length} training examples.`);
  console.log(`📂 File saved to: ${OUTPUT_FILE}`);
}

main().catch(console.error);
