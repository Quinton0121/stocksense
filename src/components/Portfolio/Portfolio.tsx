import { useState, useEffect, useMemo } from 'react';
import { fetchPaperPortfolio, closePaperTrade, fetchQuote, type PaperTrade } from '../../lib/api';
import { TrendingUp, XCircle, RefreshCw, Layers, DollarSign, Target } from 'lucide-react';

interface TradePnL {
  pnl: number;
  pnlPct: number;
  currentPrice: number;
}

function PnLProgressBar({ trade, currentPrice }: { trade: PaperTrade; currentPrice: number }) {
  if (!trade.tp || !trade.sl) return null;

  const min = Math.min(trade.price, trade.tp, trade.sl, currentPrice);
  const max = Math.max(trade.price, trade.tp, trade.sl, currentPrice);
  const range = max - min;

  const getPos = (val: number) => ((val - min) / range) * 100;

  const entryPos = getPos(trade.price);
  const currentPos = getPos(currentPrice);
  const tpPos = getPos(trade.tp);
  const slPos = getPos(trade.sl);

  const isBuy = trade.action === 'BUY';
  const isProfit = (isBuy && currentPrice >= trade.price) || (!isBuy && currentPrice <= trade.price);

  return (
    <div className="pnl-progress-container">
      <div className="pnl-progress-track">
        {/* Entry Marker */}
        <div className="pnl-marker entry" style={{ left: `${entryPos}%` }}>
          <div className="marker-label">Entry</div>
        </div>
        {/* Current Marker */}
        <div className={`pnl-marker current ${isProfit ? 'profit' : 'loss'}`} style={{ left: `${currentPos}%` }}>
          <div className="marker-point" />
        </div>
        {/* TP Marker */}
        <div className="pnl-marker tp" style={{ left: `${tpPos}%` }}>
          <div className="marker-label">TP</div>
        </div>
        {/* SL Marker */}
        <div className="pnl-marker sl" style={{ left: `${slPos}%` }}>
          <div className="marker-label">SL</div>
        </div>
      </div>
    </div>
  );
}

function PortfolioSummary({ trades, currentPrices }: { trades: PaperTrade[]; currentPrices: Record<string, number> }) {
  const stats = useMemo(() => {
    let totalPnL = 0;
    let openCount = 0;
    let winCount = 0;
    let totalTrades = trades.length;

    trades.forEach(trade => {
      const currentPrice = trade.status === 'OPEN' ? (currentPrices[trade.ticker] || trade.price) : (trade.exitPrice || trade.price);
      const multiplier = trade.action === 'BUY' ? 1 : -1;
      const pnl = (currentPrice - trade.price) * trade.quantity * multiplier;
      
      totalPnL += pnl;
      if (trade.status === 'OPEN') openCount++;
      if (pnl > 0) winCount++;
    });

    const winRate = totalTrades > 0 ? (winCount / totalTrades) * 100 : 0;
    const mockBalance = 10000 + totalPnL;

    return { totalPnL, openCount, winRate, mockBalance };
  }, [trades, currentPrices]);

  return (
    <div className="portfolio-summary-grid">
      <div className="summary-card gold">
        <div className="summary-icon"><DollarSign size={18} /></div>
        <div className="summary-content">
          <div className="summary-label">Account Value</div>
          <div className="summary-value">${stats.mockBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}</div>
        </div>
      </div>
      <div className="summary-card">
        <div className="summary-icon"><TrendingUp size={18} /></div>
        <div className="summary-content">
          <div className="summary-label">Total P/L</div>
          <div className={`summary-value ${stats.totalPnL >= 0 ? 'positive' : 'negative'}`}>
            {stats.totalPnL >= 0 ? '+' : ''}${stats.totalPnL.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </div>
        </div>
      </div>
      <div className="summary-card">
        <div className="summary-icon"><Target size={18} /></div>
        <div className="summary-content">
          <div className="summary-label">Win Rate</div>
          <div className="summary-value">{stats.winRate.toFixed(1)}%</div>
        </div>
      </div>
      <div className="summary-card">
        <div className="summary-icon"><Layers size={18} /></div>
        <div className="summary-content">
          <div className="summary-label">Open Trades</div>
          <div className="summary-value">{stats.openCount}</div>
        </div>
      </div>
    </div>
  );
}

export default function Portfolio() {
  const [trades, setTrades] = useState<PaperTrade[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [currentPrices, setCurrentPrices] = useState<Record<string, number>>({});

  const loadPortfolio = async () => {
    setIsLoading(true);
    try {
      const data = await fetchPaperPortfolio();
      setTrades(data);
      
      // Fetch current prices for open trades
      const openTickers = [...new Set(data.filter(t => t.status === 'OPEN').map(t => t.ticker))];
      const prices: Record<string, number> = {};
      await Promise.all(openTickers.map(async (t) => {
        try {
          const q = await fetchQuote(t);
          prices[t] = q.price;
        } catch (e) {
          console.error(`Failed to fetch price for ${t}`, e);
        }
      }));
      setCurrentPrices(prices);
    } catch (err) {
      console.error("Failed to load portfolio:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadPortfolio();
    
    const handleUpdate = () => loadPortfolio();
    window.addEventListener('portfolioUpdate', handleUpdate);
    return () => window.removeEventListener('portfolioUpdate', handleUpdate);
  }, []);

  const handleCloseTrade = async (id: string, ticker: string) => {
    try {
      const q = await fetchQuote(ticker);
      await closePaperTrade(id, q.price);
      loadPortfolio();
    } catch (err) {
      alert("Failed to close trade");
    }
  };

  const calculatePnL = (trade: PaperTrade): TradePnL => {
    const currentPrice = trade.status === 'OPEN' ? (currentPrices[trade.ticker] || trade.price) : (trade.exitPrice || trade.price);
    const multiplier = trade.action === 'BUY' ? 1 : -1;
    const pnl = (currentPrice - trade.price) * trade.quantity * multiplier;
    const pnlPct = ((currentPrice - trade.price) / trade.price) * 100 * multiplier;
    return { pnl, pnlPct, currentPrice };
  };

  if (isLoading && trades.length === 0) {
    return (
      <div className="loading-center">
        <div className="spinner" />
        <span>Loading Portfolio…</span>
      </div>
    );
  }

  return (
    <div className="portfolio-view">
      <div className="portfolio-header">
        <div className="portfolio-title-wrap">
          <h2 className="premium-title">Paper Portfolio</h2>
          <span className="premium-subtitle">Simulated Trading Performance</span>
        </div>
        <button className="premium-refresh-btn" onClick={loadPortfolio}>
          <RefreshCw size={14} /> Refresh Data
        </button>
      </div>

      <PortfolioSummary trades={trades} currentPrices={currentPrices} />

      {trades.length === 0 ? (
        <div className="info-box glass">
          <Sparkles size={20} style={{ color: 'var(--yellow)', marginBottom: 12 }} />
          <div>No paper trades detected yet.</div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
            Ask Gemini for a strategy in the chat, then click <strong>Paper Trade</strong> to start.
          </div>
        </div>
      ) : (
        <div className="portfolio-list">
          {trades.map((trade: PaperTrade) => {
            const { pnl, pnlPct, currentPrice } = calculatePnL(trade);
            const isProfit = pnl >= 0;

            return (
              <div key={trade.id} className={`portfolio-premium-card ${trade.status === 'CLOSED' ? 'closed' : ''}`}>
                <div className="card-inner">
                  <div className="trade-main-row">
                    <div className="trade-identity">
                      <div className="ticker-badge">{trade.ticker}</div>
                      <div className={`action-badge ${trade.action.toLowerCase()}`}>{trade.action}</div>
                      <div className="trade-meta">
                        {new Date(trade.timestamp).toLocaleDateString()}
                      </div>
                    </div>
                    <div className={`trade-pnl-chip ${isProfit ? 'profit' : 'loss'}`}>
                      <span className="pnl-value">
                        {isProfit ? '+' : ''}{pnl.toFixed(2)}
                      </span>
                      <span className="pnl-percentage">
                        {isProfit ? '+' : ''}{pnlPct.toFixed(2)}%
                      </span>
                    </div>
                  </div>

                  <div className="trade-metrics-grid">
                    <div className="metric">
                      <div className="metric-label">Entry</div>
                      <div className="metric-value">${trade.price.toFixed(2)}</div>
                    </div>
                    <div className="metric highlight">
                      <div className="metric-label">{trade.status === 'OPEN' ? 'Live Price' : 'Exit Price'}</div>
                      <div className="metric-value">${currentPrice.toFixed(2)}</div>
                    </div>
                    <div className="metric">
                      <div className="metric-label">TP / SL</div>
                      <div className="metric-value tp-sl">
                        <span className="tp">${trade.tp?.toFixed(2) || '—'}</span>
                        <span className="sep">/</span>
                        <span className="sl">${trade.sl?.toFixed(2) || '—'}</span>
                      </div>
                    </div>
                  </div>

                  <PnLProgressBar trade={trade} currentPrice={currentPrice} />

                  <div className="card-footer">
                    {trade.status === 'OPEN' ? (
                      <button 
                        className="close-trade-btn"
                        onClick={() => handleCloseTrade(trade.id, trade.ticker)}
                      >
                        <XCircle size={13} /> Close Position
                      </button>
                    ) : (
                      <div className="closed-status-tag">
                        Closed at {new Date(trade.exitTimestamp!).toLocaleTimeString()}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Add these Lucide icons for the info box
import { Sparkles } from 'lucide-react';
