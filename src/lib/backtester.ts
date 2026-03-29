import type { OHLCV } from './indicators';
import { callAiStrategy, type StrategyDecision } from './api';
import { serializeDataWindow } from './serializer';

export interface Trade {
  id: string;
  ticker: string;
  type: 'BUY' | 'SELL';
  entryTime: number;
  entryPrice: number;
  exitTime?: number;
  exitPrice?: number;
  tp?: number;
  sl?: number;
  status: 'OPEN' | 'CLOSED';
  pnl: number;
  pnlPct: number;
  rationale: string;
}

export interface BacktestResult {
  ticker: string;
  trades: Trade[];
  totalReturn: number;
  winRate: number;
  maxDrawdown: number;
  initialBalance: number;
  finalBalance: number;
}

const SYSTEM_PROMPT = `You are the AI Strategy Execution Agent for StockSense. 
Your goal is to evaluate a specific point in time on a stock chart and decide if it's a high-probability BUY, SELL, or HOLD.

Rules:
1. Base your decision ONLY on the provided OHLCV data and technical indicators.
2. If you choose BUY or SELL, you MUST provide a Rationale, a Take Profit (TP), and a Stop Loss (SL).
3. If holding, provide a Rationale for why no entry is clear.
4. Output MUST be valid JSON.

JSON Format:
{
  "action": "BUY" | "SELL" | "HOLD",
  "confidence": 0.0 - 1.0,
  "rationale": "Short explanation in Cantonese/English mix",
  "tp": number (target price),
  "sl": number (stop loss price)
}`;

export async function runBacktest(
  ticker: string, 
  ohlcv: OHLCV[], 
  options = { windowSize: 30, stepSize: 5, maxRequests: 20 }
): Promise<BacktestResult> {
  const trades: Trade[] = [];
  let currentBalance = 10000; // Mock $10k
  const initialBalance = currentBalance;
  
  // Start from the windowSize-th bar to have enough history
  let i = options.windowSize;
  let requestsMade = 0;

  while (i < ohlcv.length && requestsMade < options.maxRequests) {
    const historicalWindow = ohlcv.slice(i - options.windowSize, i);
    const currentBar = ohlcv[i];
    
    // 1. Get AI Decision
    const context = serializeDataWindow(historicalWindow, ticker);
    const userMsg = `Determine the next move for ${ticker} at ${new Date(currentBar.time * 1000).toISOString()}. Current Price: ${currentBar.close}.`;
    
    try {
      // Rate limiting: wait 1s between decisions
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      const decision: StrategyDecision = await callAiStrategy({
        systemInstruction: SYSTEM_PROMPT,
        context,
        userMessage: userMsg
      });

      if (decision.action !== 'HOLD') {
        const trade: Trade = {
          id: i.toString(),
          ticker,
          type: decision.action as 'BUY' | 'SELL',
          entryTime: currentBar.time,
          entryPrice: currentBar.close,
          tp: decision.tp,
          sl: decision.sl,
          status: 'OPEN',
          pnl: 0,
          pnlPct: 0,
          rationale: decision.rationale
        };

        // 2. Simulate Trade Outcome
        // We look forward to see if TP or SL is hit
        // To keep backtest simple, we scan the subsequent bars
        let exitBar = null;
        for (let j = i + 1; j < ohlcv.length; j++) {
          const bar = ohlcv[j];
          if (trade.type === 'BUY') {
            if (trade.sl && bar.low <= trade.sl) {
              exitBar = { ...bar, close: trade.sl }; // Exit at SL
              break;
            }
            if (trade.tp && bar.high >= trade.tp) {
              exitBar = { ...bar, close: trade.tp }; // Exit at TP
              break;
            }
          } else {
            if (trade.sl && bar.high >= trade.sl) {
              exitBar = { ...bar, close: trade.sl };
              break;
            }
            if (trade.tp && bar.low <= trade.tp) {
              exitBar = { ...bar, close: trade.tp };
              break;
            }
          }
        }

        // 3. Finalize Trade
        if (exitBar) {
          trade.status = 'CLOSED';
          trade.exitTime = exitBar.time;
          trade.exitPrice = exitBar.close;
          
          const multiplier = trade.type === 'BUY' ? 1 : -1;
          trade.pnlPct = ((trade.exitPrice - trade.entryPrice) / trade.entryPrice) * multiplier;
          trade.pnl = currentBalance * trade.pnlPct;
          currentBalance += trade.pnl;
          trades.push(trade);
        } else {
          // Trade still open at end of data
          trade.status = 'OPEN';
          const lastBar = ohlcv[ohlcv.length - 1];
          trade.exitTime = lastBar.time;
          trade.exitPrice = lastBar.close;
          const multiplier = trade.type === 'BUY' ? 1 : -1;
          trade.pnlPct = ((trade.exitPrice - trade.entryPrice) / trade.entryPrice) * multiplier;
          trade.pnl = currentBalance * trade.pnlPct;
          currentBalance += trade.pnl;
          trades.push(trade);
        }
        
        requestsMade++;
        // If we entered a trade, move index to the end of that trade to avoid overlapping entries
        // Or keep it simple and just skip stepSize
      }
    } catch (e) {
      console.error("Backtest step failed:", e);
    }
    
    i += options.stepSize;
  }

  const winCount = trades.filter(t => t.pnl > 0).length;
  const winRate = trades.length > 0 ? (winCount / trades.length) * 100 : 0;
  
  return {
    ticker,
    trades,
    totalReturn: ((currentBalance - initialBalance) / initialBalance) * 100,
    winRate,
    maxDrawdown: 0, // Simplified for now
    initialBalance,
    finalBalance: currentBalance
  };
}
