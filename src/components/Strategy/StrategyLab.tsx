import { useState, useCallback } from 'react';
import { Play, Activity, Clock, ShieldAlert } from 'lucide-react';
import { runBacktest, type BacktestResult } from '../../lib/backtester';
import type { OHLCV } from '../../lib/indicators';

interface Props {
  ticker: string;
  data: OHLCV[];
  onSelectTicker?: (ticker: string) => void;
}

export default function StrategyLab({ ticker, data }: Props) {
  const [isRunning, setIsRunning] = useState(false);
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [maxRequests, setMaxRequests] = useState(10);

  const startTraining = useCallback(async () => {
    if (data.length < 50) return;
    setIsRunning(true);
    setResult(null);
    setResult(null);

    try {
      // We wrap the backtester to update progress if we had a more granular hook,
      // but for now we'll just run it.
      const res = await runBacktest(ticker, data, {
        windowSize: 30,
        stepSize: Math.max(1, Math.floor(data.length / (maxRequests * 2))),
        maxRequests
      });
      setResult(res);
    } catch (err) {
      console.error("Backtest failed:", err);
    } finally {
      setIsRunning(false);
      setIsRunning(false);
    }
  }, [ticker, data, maxRequests]);

  const isPositive = (result?.totalReturn ?? 0) >= 0;

  return (
    <div className="strategy-lab" style={{ padding: 24, flex: 1, overflow: 'auto' }}>
      <div className="lab-header">
        <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Activity size={20} color="var(--purple)" />
          AI Strategy Lab — Training Mode
        </h2>
        <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 4 }}>
          Feed historical data into the AI to "train" its decision-making confidence.
        </p>
      </div>

      <div className="lab-grid" style={{ display: 'grid', gridTemplateColumns: '300px 1fr', gap: 24, marginTop: 24 }}>
        {/* Sidebar: Config */}
        <div className="lab-config-card card">
          <h3>Simulation Config</h3>
          
          <div className="config-item">
            <label>Training Ticker</label>
            <div className="ticker-pill">{ticker}</div>
          </div>

          <div className="config-item">
            <label>Data Points (Bars)</label>
            <div className="value-label">{data.length} candles available</div>
          </div>

          <div className="config-item">
            <label>Accuracy vs. Velocity</label>
            <select 
              value={maxRequests} 
              onChange={e => setMaxRequests(parseInt(e.target.value))}
              disabled={isRunning}
            >
              <option value="5">Rapid (5 decisions)</option>
              <option value="10">Balanced (10 decisions)</option>
              <option value="20">Deep (20 decisions)</option>
            </select>
          </div>

          <button 
            className="btn-primary start-btn" 
            onClick={startTraining} 
            disabled={isRunning || data.length < 50}
            style={{ width: '100%', marginTop: 20 }}
          >
            {isRunning ? (
              <>
                <div className="spinner-small" />
                Training...
              </>
            ) : (
              <>
                <Play size={14} /> Start Training Session
              </>
            )}
          </button>

          <div className="disclaimer-mini">
            <ShieldAlert size={12} />
            <span>AI decisions are for analytical training only. Not financial advice.</span>
          </div>
        </div>

        {/* Main: Results */}
        <div className="lab-results">
          {!result && !isRunning && (
            <div className="empty-state">
              <Clock size={48} color="var(--border-bright)" />
              <h3>Ready to start training</h3>
              <p>Select a configuration and click "Start" to see how the AI performs on {ticker}.</p>
            </div>
          )}

          {isRunning && (
            <div className="loading-state">
              <div className="spinner" />
              <h3>AI is analyzing historical patterns...</h3>
              <p>Simulating trades and calculating PnL.</p>
            </div>
          )}

          {result && (
            <div className="results-container">
              <div className="stats-row">
                <div className="stat-card">
                  <span className="stat-label">Total Return</span>
                  <span className={`stat-value ${isPositive ? 'positive' : 'negative'}`}>
                    {result.totalReturn.toFixed(2)}%
                  </span>
                </div>
                <div className="stat-card">
                  <span className="stat-label">Win Rate</span>
                  <span className="stat-value">{result.winRate.toFixed(1)}%</span>
                </div>
                <div className="stat-card">
                  <span className="stat-label">Trades</span>
                  <span className="stat-value">{result.trades.length}</span>
                </div>
              </div>

              <h3>Trade Log</h3>
              <div className="trade-list">
                {result.trades.map((t, idx) => (
                  <div key={idx} className="trade-item">
                    <div className="trade-header">
                      <span className={`trade-type ${t.type.toLowerCase()}`}>{t.type}</span>
                      <span className="trade-time">{new Date(t.entryTime * 1000).toLocaleDateString()}</span>
                      <span className={`trade-pnl ${t.pnl >= 0 ? 'positive' : 'negative'}`}>
                        {t.pnlPct >= 0 ? '+' : ''}{(t.pnlPct * 100).toFixed(2)}%
                      </span>
                    </div>
                    <p className="trade-rationale">{t.rationale}</p>
                    <div className="trade-details">
                      Entry: ${t.entryPrice.toFixed(2)} → Exit: ${t.exitPrice?.toFixed(2)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
