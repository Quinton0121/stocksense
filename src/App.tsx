import { useState, useEffect, useCallback, useRef, useMemo, Component, type ReactNode } from 'react';
import { BarChart2, Filter, Globe, Search as SearchIcon, Sparkles, TrendingUp, AlertTriangle } from 'lucide-react';
import ChartView from './components/Chart/ChartView';
import SignalDecoder from './components/Chart/SignalDecoder';
import GeminiChat from './components/GeminiChat/ChatPanel';
import Watchlist from './components/Watchlist/Watchlist';
import Screener from './components/Screener/Screener';
import StrategyLab from './components/Strategy/StrategyLab';
import Portfolio from './components/Portfolio/Portfolio';
import { fetchOHLCV, fetchQuote, searchTickers, fetchNews, callGemini, type Quote, type SearchResult, type NewsItem } from './lib/api';
import type { OHLCV } from './lib/indicators';
import { getIndicatorSummary } from './lib/indicators';
import type { DrawingCommand, AppAction } from './lib/chartDrawing';
import { buildGeminiPayload, type AppState } from './lib/serializer';
import { parseGeminiResponse } from './lib/chartDrawing';
import './index.css';

type Tab = 'chart' | 'screener' | 'macro' | 'strategy' | 'portfolio';
type Timeframe = '1D' | '1W' | '1M' | '3M' | '1Y' | '5Y';
const TIMEFRAMES: Timeframe[] = ['1D', '1W', '1M', '3M', '1Y', '5Y'];

const DEFAULT_WATCHLIST = ['AAPL', 'NVDA', 'MSFT', 'TSLA', 'SPY', 'QQQ'];

// Simple Error Boundary
class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() { return { hasError: true }; }
  render() {
    if (this.state.hasError) {
      return (
        <div className="loading-center" style={{ background: 'var(--bg-base)', height: '100vh', width: '100vw' }}>
          <AlertTriangle size={48} color="var(--red)" />
          <h2 style={{ marginTop: 16 }}>Something went wrong</h2>
          <p style={{ color: 'var(--text-muted)', marginTop: 8 }}>The app encountered a rendering error.</p>
          <button className="btn-primary" style={{ marginTop: 24 }} onClick={() => window.location.reload()}>Reload App</button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [tab, setTab] = useState<Tab>('chart');
  const [ticker, setTicker] = useState('NVDA');
  const [timeframe, setTimeframe] = useState<Timeframe>('3M');
  const [ohlcv, setOhlcv] = useState<OHLCV[]>([]);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [isLoadingChart, setIsLoadingChart] = useState(false);

  const [watchlist, setWatchlist] = useState<string[]>(DEFAULT_WATCHLIST);
  const [watchlistQuotes, setWatchlistQuotes] = useState<Record<string, Quote>>({});

  const [showChat, setShowChat] = useState(false);
  const [drawings, setDrawings] = useState<DrawingCommand[]>([]);

  // AI Analysis state
  const [aiAnalysis, setAiAnalysis] = useState('');
  const [isAiLoading, setIsAiLoading] = useState(false);

  // Search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [showSearch, setShowSearch] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Load chart data + News
  useEffect(() => {
    setIsLoadingChart(true);
    setOhlcv([]);
    setNews([]);
    Promise.all([
      fetchOHLCV(ticker, timeframe),
      fetchQuote(ticker),
      fetchNews(ticker)
    ])
      .then(([data, q, n]) => { 
        setOhlcv(data); 
        setQuote(q);
        setNews(n);
      })
      .catch(console.error)
      .finally(() => setIsLoadingChart(false));
  }, [ticker, timeframe]);

  // Real-time polling for current quote (60s)
  useEffect(() => {
    const interval = setInterval(() => {
      if (ticker) {
        fetchQuote(ticker)
          .then(setQuote)
          .catch(err => {
            console.warn(`Polling failed for ${ticker}:`, err);
            // If fetch fails, we keep the previous quote but mark it as stale if we can
            setQuote(prev => prev ? { ...prev, isStale: true } : prev);
          });
      }
    }, 60000); // Increased to 60s for stability
    return () => clearInterval(interval);
  }, [ticker]);

  // Load watchlist quotes
  useEffect(() => {
    watchlist.forEach(t => {
      fetchQuote(t).then(q => setWatchlistQuotes(prev => ({ ...prev, [t]: q }))).catch(() => {});
    });
  }, [watchlist]);

  // Search debounce
  useEffect(() => {
    clearTimeout(searchTimer.current);
    if (searchQuery.length < 1) { setSearchResults([]); return; }
    searchTimer.current = setTimeout(() => {
      searchTickers(searchQuery).then(setSearchResults);
    }, 300);
  }, [searchQuery]);

  // Global event for SignalDecoder to open chat
  useEffect(() => {
    const handleOpenGemini = () => setShowChat(true);
    window.addEventListener('openGemini', handleOpenGemini);
    return () => window.removeEventListener('openGemini', handleOpenGemini);
  }, []);

  const selectTicker = useCallback((t: string) => {
    setTicker(t.toUpperCase());
    setDrawings([]);
    setShowSearch(false);
    setSearchQuery('');
    setTab('chart');
    setAiAnalysis('');
  }, []);

  const addToWatchlist = useCallback((t: string) => {
    setWatchlist(prev => prev.includes(t) ? prev : [...prev, t]);
  }, []);

  const removeFromWatchlist = useCallback((t: string) => {
    setWatchlist(prev => prev.filter(x => x !== t));
  }, []);

  const indicators = useMemo(() => {
    return ohlcv.length >= 50 ? getIndicatorSummary(ohlcv) : null;
  }, [ohlcv]);

  // App state for Gemini
  const appState: AppState = useMemo(() => ({
    ticker,
    timeframe,
    currentPrice: quote?.price ?? null,
    priceChange: quote?.change ?? null,
    priceChangePct: quote?.changePct ?? null,
    indicators,
    recentCandles: ohlcv,
    news: news,
    watchlist,
  }), [ticker, timeframe, quote, indicators, ohlcv, news, watchlist]);

  // Trigger AI Analysis automatically when data is ready
  useEffect(() => {
    if (ohlcv.length > 0 && ticker && !aiAnalysis && !isAiLoading) {
      const getAnalysis = async () => {
        setIsAiLoading(true);
        try {
          const payload = buildGeminiPayload(appState, "Perform a 'Natural Language Decoder' analysis of this chart. Focus on translating MACD and RSI into normal language and correlate with news.", [], false, ohlcv);
          const rawResponse = await callGemini({ ...payload, teachingMode: false });
          const parsed = parseGeminiResponse(rawResponse);
          setAiAnalysis(parsed.message);
          if (parsed.drawings.length > 0) setDrawings(prev => [...prev, ...parsed.drawings]);
        } catch (err: any) {
          console.error("AI Analysis failed:", err);
          const errorMessage = err.message || "Unknown error occurred";
          setAiAnalysis(`⚠️ AI 分析失敗: ${errorMessage}\n\n請確保後台 Worker 正在運行，或檢查 API Key 是否正確。`);
        } finally {
          setIsAiLoading(false);
        }
      };
      getAnalysis();
    }
  }, [ohlcv.length, ticker, aiAnalysis, isAiLoading, appState]);

  // Gemini action handler
  const handleGeminiAction = useCallback((action: AppAction) => {
    switch (action.type) {
      case 'set_timeframe':
        if (TIMEFRAMES.includes(action.value as Timeframe)) setTimeframe(action.value as Timeframe);
        break;
      case 'navigate':
        selectTicker(action.ticker);
        break;
      case 'add_indicator':
        // TradingView widget handles indicators now
        break;
      case 'add_to_watchlist':
        addToWatchlist(action.ticker);
        break;
    }
  }, [selectTicker, addToWatchlist]);

  const isUp = (quote?.change ?? 0) >= 0;

  return (
    <ErrorBoundary>
      <div className="app">
      {/* ─── Top Bar ─────────────────────────────────────────────────────────── */}
      <header className="app-topbar">
        <div className="logo">
          <div className="logo-icon">📈</div>
          StockSense
        </div>

        {/* Search */}
        <div className="search-bar" style={{ position: 'relative' }}>
          <SearchIcon size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          <input
            value={searchQuery}
            onChange={e => { setSearchQuery(e.target.value); setShowSearch(true); }}
            onFocus={() => setShowSearch(true)}
            onBlur={() => setTimeout(() => setShowSearch(false), 150)}
            placeholder="Search ticker or company…"
          />
          {showSearch && searchResults.length > 0 && (
            <div className="search-results">
              {searchResults.slice(0, 8).map(r => (
                <div key={r.ticker} className="search-result-item" onMouseDown={() => selectTicker(r.ticker)}>
                  <span className="search-result-ticker">{r.ticker}</span>
                  <span className="search-result-name">{r.name}</span>
                  <span style={{ marginLeft: 'auto', fontSize: 10, color: 'var(--text-muted)' }}>{r.exchange}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Nav tabs */}
        <nav className="nav-tabs">
          <button className={`nav-tab ${tab === 'chart' ? 'active' : ''}`} onClick={() => setTab('chart')}>
            <BarChart2 size={12} /> Narrative
          </button>
          <button className={`nav-tab ${tab === 'screener' ? 'active' : ''}`} onClick={() => setTab('screener')}>
            <Filter size={12} /> Screener
          </button>
          <button className={`nav-tab ${tab === 'macro' ? 'active' : ''}`} onClick={() => setTab('macro')}>
            <Globe size={12} /> Macro
          </button>
          <button className={`nav-tab ${tab === 'strategy' ? 'active' : ''}`} onClick={() => setTab('strategy')}>
            <Sparkles size={12} /> Strategy Lab
          </button>
          <button className={`nav-tab ${tab === 'portfolio' ? 'active' : ''}`} onClick={() => setTab('portfolio')}>
            <TrendingUp size={12} /> Portfolio
          </button>
        </nav>

        <button className={`gemini-btn ${showChat ? 'active' : ''}`} onClick={() => setShowChat(c => !c)}>
          <Sparkles size={13} /> Gemini AI
        </button>
      </header>

      {/* ─── Sidebar ─────────────────────────────────────────────────────────── */}
      <aside className="app-sidebar">
        <Watchlist
          items={watchlist.map(t => ({ ticker: t, quote: watchlistQuotes[t] }))}
          activeTicker={ticker}
          onSelect={selectTicker}
          onAdd={addToWatchlist}
          onRemove={removeFromWatchlist}
        />
      </aside>

      {/* ─── Main ────────────────────────────────────────────────────────────── */}
      <main className="app-main">
        {tab === 'chart' && (
          <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
            {/* New Signal Decoder Panel */}
            <SignalDecoder 
              appState={appState} 
              data={ohlcv} 
              aiAnalysis={aiAnalysis} 
              isLoading={isAiLoading || isLoadingChart} 
            />

            {/* Chart Area */}
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
              <div className="chart-toolbar">
                {quote && (
                  <div className={`current-price ${quote.isStale ? 'stale' : ''}`}>
                    <div className="live-indicator-wrap" title={quote.isStale ? "Connection Lost - Showing Stale Data" : "Live Price Polling Every 60s"}>
                      <div className={`live-dot ${quote.isStale ? 'offline' : ''}`} />
                      <span>{quote.isStale ? 'Stale' : 'Live'}</span>
                    </div>
                    <span className="price-value">${quote.price.toFixed(2)}</span>
                    <span className={`price-change ${isUp ? 'positive' : 'negative'}`}>
                      {isUp ? '+' : ''}{quote.change.toFixed(2)} ({isUp ? '+' : ''}{quote.changePct.toFixed(2)}%)
                    </span>
                  </div>
                )}

                <div className="indicator-btns">
                  <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>Use internal TradingView tools for indicators &amp; drawing</span>
                </div>

                <div className="timeframe-btns">
                  {TIMEFRAMES.map(tf => (
                    <button key={tf} className={`tf-btn ${timeframe === tf ? 'active' : ''}`} onClick={() => setTimeframe(tf)}>{tf}</button>
                  ))}
                </div>
              </div>

              <div className="main-content" style={{ flex: 1, overflow: 'hidden' }}>
                <div className="chart-area">
                  {isLoadingChart ? (
                    <div className="loading-center">
                      <div className="spinner" />
                      <span>Loading {ticker}…</span>
                    </div>
                  ) : ohlcv.length > 0 ? (
                    <ChartView
                      ticker={ticker}
                      drawings={drawings}
                    />
                  ) : (
                    <div className="loading-center">
                      <BarChart2 size={40} style={{ color: 'var(--border-bright)' }} />
                      <span>No data available for {ticker}</span>
                    </div>
                  )}
                </div>

                {/* Gemini Chat panel (overlay/side) */}
                {showChat && (
                  <GeminiChat
                    appState={appState}
                    data={ohlcv}
                    onClose={() => setShowChat(false)}
                    onDrawings={newDrawings => setDrawings(prev => [...prev, ...newDrawings])}
                    onAction={handleGeminiAction}
                    onClearDrawings={() => setDrawings([])}
                    hasDrawings={drawings.length > 0}
                  />
                )}
              </div>
            </div>
          </div>
        )}

        {tab === 'screener' && <Screener onSelectTicker={t => { selectTicker(t); setTab('chart'); }} />}

        {tab === 'macro' && (
          <div style={{ padding: 24, flex: 1, overflow: 'auto' }}>
            <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 16 }}>Macro Dashboard</div>
            <div className="info-box">
              🚧 Macro dashboard coming in Phase 2. Will include: <strong>VIX, DXY, 10Y Yield, Gold, Oil, Fear &amp; Greed Index, Sector Heatmap</strong>.
            </div>
          </div>
        )}

        {tab === 'strategy' && <StrategyLab ticker={ticker} data={ohlcv} />}
        
        {tab === 'portfolio' && <Portfolio />}
      </main>
    </div>
    </ErrorBoundary>
  );
}
