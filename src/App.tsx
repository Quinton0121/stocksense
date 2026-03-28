import { useState, useEffect, useCallback, useRef, useMemo, Component, type ReactNode } from 'react';
import { BarChart2, Filter, Globe, Search as SearchIcon, Sparkles, TrendingUp, TrendingDown, AlertTriangle } from 'lucide-react';
import ChartView from './components/Chart/ChartView';
import GeminiChat from './components/GeminiChat/ChatPanel';
import Watchlist from './components/Watchlist/Watchlist';
import Screener from './components/Screener/Screener';
import NewsFeed from './components/News/NewsFeed';
import { fetchOHLCV, fetchQuote, searchTickers, type Quote, type SearchResult } from './lib/api';
import type { OHLCV } from './lib/indicators';
import { getIndicatorSummary } from './lib/indicators';
import type { DrawingCommand, AppAction } from './lib/chartDrawing';
import type { AppState } from './lib/serializer';
import './index.css';

type Tab = 'chart' | 'screener' | 'macro';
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
  const [isLoadingChart, setIsLoadingChart] = useState(false);

  const [watchlist, setWatchlist] = useState<string[]>(DEFAULT_WATCHLIST);
  const [watchlistQuotes, setWatchlistQuotes] = useState<Record<string, Quote>>({});

  const [showChat, setShowChat] = useState(false);
  const [drawings, setDrawings] = useState<DrawingCommand[]>([]);

  // Bottom panel tab: news or indicators
  const [bottomTab, setBottomTab] = useState<'news' | 'info'>('news');

  // Search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [showSearch, setShowSearch] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout>>();

  // Indicator toggles
  const [showEMA20, setShowEMA20] = useState(true);
  const [showEMA50, setShowEMA50] = useState(true);
  const [showEMA200, setShowEMA200] = useState(false);
  const [showBB, setShowBB] = useState(false);
  const [showRSI, setShowRSI] = useState(false);
  const [showMACD, setShowMACD] = useState(false);

  // Load chart data
  useEffect(() => {
    setIsLoadingChart(true);
    setOhlcv([]);
    Promise.all([fetchOHLCV(ticker, timeframe), fetchQuote(ticker)])
      .then(([data, q]) => { setOhlcv(data); setQuote(q); })
      .catch(console.error)
      .finally(() => setIsLoadingChart(false));
  }, [ticker, timeframe]);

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

  const selectTicker = useCallback((t: string) => {
    setTicker(t.toUpperCase());
    setDrawings([]);
    setShowSearch(false);
    setSearchQuery('');
    setTab('chart');
  }, []);

  const addToWatchlist = useCallback((t: string) => {
    setWatchlist(prev => prev.includes(t) ? prev : [...prev, t]);
  }, []);

  const removeFromWatchlist = useCallback((t: string) => {
    setWatchlist(prev => prev.filter(x => x !== t));
  }, []);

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
        if (action.name === 'RSI') setShowRSI(true);
        if (action.name === 'MACD') setShowMACD(true);
        if (action.name === 'BB') setShowBB(true);
        if (action.name === 'EMA20') setShowEMA20(true);
        if (action.name === 'EMA50') setShowEMA50(true);
        if (action.name === 'EMA200') setShowEMA200(true);
        break;
      case 'add_to_watchlist':
        addToWatchlist(action.ticker);
        break;
    }
  }, [selectTicker, addToWatchlist]);

  const indicators = useMemo(() => {
    return ohlcv.length >= 50 ? getIndicatorSummary(ohlcv) : null;
  }, [ohlcv]);

  // App state for Gemini
  const appState: AppState = {
    ticker,
    timeframe,
    currentPrice: quote?.price ?? null,
    priceChange: quote?.change ?? null,
    priceChangePct: quote?.changePct ?? null,
    indicators,
    recentCandles: ohlcv,
    news: [],
    watchlist,
  };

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
            <BarChart2 size={12} /> Chart
          </button>
          <button className={`nav-tab ${tab === 'screener' ? 'active' : ''}`} onClick={() => setTab('screener')}>
            <Filter size={12} /> Screener
          </button>
          <button className={`nav-tab ${tab === 'macro' ? 'active' : ''}`} onClick={() => setTab('macro')}>
            <Globe size={12} /> Macro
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
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
            {/* Toolbar */}
            <div className="chart-toolbar">
              <div className="ticker-display">
                <span className="ticker-symbol">{ticker}</span>
                {quote && (
                  <>
                    <span className={`ticker-price ${isUp ? 'positive' : 'negative'}`}>
                      ${quote.price.toFixed(2)}
                    </span>
                    <span className={`ticker-change-badge ${isUp ? 'positive' : 'negative'}`}>
                      {isUp ? <TrendingUp size={10} style={{ display: 'inline', marginRight: 2 }} /> : <TrendingDown size={10} style={{ display: 'inline', marginRight: 2 }} />}
                      {quote.change >= 0 ? '+' : ''}{quote.change.toFixed(2)} ({quote.changePct >= 0 ? '+' : ''}{quote.changePct.toFixed(2)}%)
                    </span>
                  </>
                )}
              </div>

              <div className="indicator-btns">
                <button className={`ind-btn ${showEMA20 ? 'active' : ''}`} onClick={() => setShowEMA20(v => !v)} style={{ color: showEMA20 ? '#f7c948' : undefined, borderColor: showEMA20 ? 'rgba(247,201,72,0.4)' : undefined }}>EMA20</button>
                <button className={`ind-btn ${showEMA50 ? 'active' : ''}`} onClick={() => setShowEMA50(v => !v)} style={{ color: showEMA50 ? 'var(--accent)' : undefined, borderColor: showEMA50 ? 'rgba(79,142,247,0.4)' : undefined }}>EMA50</button>
                <button className={`ind-btn ${showEMA200 ? 'active' : ''}`} onClick={() => setShowEMA200(v => !v)} style={{ color: showEMA200 ? 'var(--purple)' : undefined, borderColor: showEMA200 ? 'rgba(167,139,250,0.4)' : undefined }}>EMA200</button>
                <button className={`ind-btn ${showBB ? 'active' : ''}`} onClick={() => setShowBB(v => !v)}>BB</button>
              </div>

              <div className="timeframe-btns">
                {TIMEFRAMES.map(tf => (
                  <button key={tf} className={`tf-btn ${timeframe === tf ? 'active' : ''}`} onClick={() => setTimeframe(tf)}>{tf}</button>
                ))}
              </div>
            </div>

            {/* Chart + Chat layout */}
            <div className="main-content" style={{ flex: 1, overflow: 'hidden' }}>
              <div className="chart-area">
                {isLoadingChart ? (
                  <div className="loading-center">
                    <div className="spinner" />
                    <span>Loading {ticker}…</span>
                  </div>
                ) : ohlcv.length > 0 ? (
                  <ChartView
                    data={ohlcv}
                    drawings={drawings}
                    showEMA20={showEMA20}
                    showEMA50={showEMA50}
                    showEMA200={showEMA200}
                    showBB={showBB}
                    showRSI={showRSI}
                    showMACD={showMACD}
                  />
                ) : (
                  <div className="loading-center">
                    <BarChart2 size={40} style={{ color: 'var(--border-bright)' }} />
                    <span>No data available for {ticker}</span>
                    <span style={{ fontSize: 11 }}>Make sure the Worker is running</span>
                  </div>
                )}

                {/* Bottom panel: News + indicators */}
                <div style={{ borderTop: '1px solid var(--border)', maxHeight: 220, overflow: 'hidden', display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
                  <div className="panel-tabs">
                    <button className={`panel-tab ${bottomTab === 'news' ? 'active' : ''}`} onClick={() => setBottomTab('news')}>
                      📰 News
                    </button>
                    <button className={`panel-tab ${bottomTab === 'info' ? 'active' : ''}`} onClick={() => setBottomTab('info')}>
                      📊 Indicators
                    </button>
                  </div>
                  <div style={{ flex: 1, overflow: 'auto', padding: 12 }}>
                    {bottomTab === 'news' && <NewsFeed ticker={ticker} />}
                    {bottomTab === 'info' && appState.indicators && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        {[
                          { label: 'RSI(14)', value: `${appState.indicators.rsi}`, sub: appState.indicators.rsiSignal, color: appState.indicators.rsiSignal === 'oversold' ? 'var(--green)' : appState.indicators.rsiSignal === 'overbought' ? 'var(--red)' : 'var(--text-secondary)' },
                          { label: 'MACD', value: appState.indicators.macdSignal, sub: '', color: appState.indicators.macdSignal?.includes('bullish') ? 'var(--green)' : 'var(--red)' },
                          { label: 'BB Position', value: appState.indicators.bbPosition, sub: '', color: 'var(--text-secondary)' },
                          { label: 'EMA Trend', value: appState.indicators.ema20aboveEMA50 ? 'Bullish' : 'Bearish', sub: `Price ${appState.indicators.priceVsEMA20} vs EMA20`, color: appState.indicators.ema20aboveEMA50 ? 'var(--green)' : 'var(--red)' },
                        ].map(item => (
                          <div key={item.label} style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', borderRadius: 8, padding: '8px 12px', minWidth: 120 }}>
                            <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: 4 }}>{item.label}</div>
                            <div style={{ fontSize: 15, fontWeight: 700, fontFamily: 'JetBrains Mono', color: item.color }}>{item.value}</div>
                            {item.sub && <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>{item.sub}</div>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Gemini Chat panel */}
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
      </main>
    </div>
    </ErrorBoundary>
  );
}
