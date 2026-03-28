import { useState, useCallback } from 'react';
import { Filter, ArrowUpDown } from 'lucide-react';
import { runScreener, type ScreenerResult, type ScreenerFilters } from '../../lib/api';

interface Props {
  onSelectTicker: (ticker: string) => void;
}

type SortKey = 'ticker' | 'price' | 'changePct' | 'volume' | 'rsi' | 'marketCap';

const PRESET_FILTERS: Record<string, ScreenerFilters & { label: string }> = {
  oversold: { label: '🟢 Oversold (RSI<30)', rsiMax: 30 },
  overbought: { label: '🔴 Overbought (RSI>70)', rsiMin: 70 },
  big_movers: { label: '⚡ Big Movers (>3%)', changeMin: 3 },
  volume_spike: { label: '📊 Volume Spike', volumeMin: 5_000_000 },
};

export default function Screener({ onSelectTicker }: Props) {
  const [filters, setFilters] = useState<ScreenerFilters>({});
  const [results, setResults] = useState<ScreenerResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('changePct');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [error, setError] = useState('');

  const runFilter = useCallback(async (f: ScreenerFilters) => {
    setIsLoading(true);
    setError('');
    try {
      const data = await runScreener(f);
      setResults(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Screener failed');
    } finally {
      setIsLoading(false);
    }
  }, []);

  const sortedResults = [...results].sort((a, b) => {
    const av = a[sortKey] ?? 0;
    const bv = b[sortKey] ?? 0;
    if (typeof av === 'string') return sortDir === 'asc' ? av.localeCompare(bv as string) : (bv as string).localeCompare(av);
    return sortDir === 'asc' ? (av as number) - (bv as number) : (bv as number) - (av as number);
  });

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('desc'); }
  };

  const fmtVol = (v: number) => v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : v >= 1000 ? `${(v / 1000).toFixed(0)}K` : v.toString();
  const fmtMCap = (v?: number) => !v ? '—' : v >= 1e12 ? `$${(v / 1e12).toFixed(1)}T` : v >= 1e9 ? `$${(v / 1e9).toFixed(1)}B` : `$${(v / 1e6).toFixed(0)}M`;

  return (
    <div className="screener">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <Filter size={14} style={{ color: 'var(--text-muted)' }} />
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>S&amp;P 500 Screener</span>
      </div>

      {/* Preset filters */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {Object.entries(PRESET_FILTERS).map(([key, preset]) => (
          <button
            key={key}
            className="btn-primary"
            style={{ background: 'var(--bg-raised)', color: 'var(--text-secondary)', border: '1px solid var(--border)', fontSize: 11 }}
            onClick={() => { setFilters(preset); runFilter(preset); }}
          >
            {preset.label}
          </button>
        ))}
      </div>

      {/* Custom filters */}
      <div className="screener-filters">
        <div className="filter-group">
          <span className="filter-label">RSI</span>
          <input className="filter-input" type="number" placeholder="min" min={0} max={100}
            value={filters.rsiMin ?? ''}
            onChange={e => setFilters(f => ({ ...f, rsiMin: e.target.value ? Number(e.target.value) : undefined }))} />
          <span style={{ color: 'var(--text-muted)' }}>–</span>
          <input className="filter-input" type="number" placeholder="max" min={0} max={100}
            value={filters.rsiMax ?? ''}
            onChange={e => setFilters(f => ({ ...f, rsiMax: e.target.value ? Number(e.target.value) : undefined }))} />
        </div>
        <div className="filter-group">
          <span className="filter-label">Change%</span>
          <input className="filter-input" type="number" placeholder="min%"
            value={filters.changeMin ?? ''}
            onChange={e => setFilters(f => ({ ...f, changeMin: e.target.value ? Number(e.target.value) : undefined }))} />
        </div>
        <div className="filter-group">
          <span className="filter-label">Volume</span>
          <input className="filter-input" type="number" placeholder="min(M)" step="0.5"
            value={filters.volumeMin ? filters.volumeMin / 1_000_000 : ''}
            onChange={e => setFilters(f => ({ ...f, volumeMin: e.target.value ? Number(e.target.value) * 1_000_000 : undefined }))} />
        </div>
        <button className="btn-primary" onClick={() => runFilter(filters)} disabled={isLoading}>
          {isLoading ? 'Scanning…' : 'Run Scan'}
        </button>
      </div>

      {error && <div style={{ color: 'var(--red)', fontSize: 12, padding: '8px 0' }}>{error}</div>}

      {/* Results table */}
      {sortedResults.length > 0 && (
        <div className="screener-table-wrap">
          <table className="screener-table">
            <thead>
              <tr>
                {([['ticker', 'Ticker'], ['price', 'Price'], ['changePct', 'Change%'], ['volume', 'Volume'], ['rsi', 'RSI'], ['marketCap', 'Mkt Cap']] as [SortKey, string][]).map(([key, label]) => (
                  <th key={key} onClick={() => toggleSort(key)}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      {label} <ArrowUpDown size={10} />
                    </span>
                  </th>
                ))}
                <th>Sector</th>
              </tr>
            </thead>
            <tbody>
              {sortedResults.map(row => {
                const isUp = row.changePct >= 0;
                const rsiColor = !row.rsi ? '' : row.rsi < 30 ? 'var(--green)' : row.rsi > 70 ? 'var(--red)' : 'var(--text-secondary)';
                return (
                  <tr key={row.ticker} onClick={() => onSelectTicker(row.ticker)}>
                    <td style={{ fontWeight: 700, color: 'var(--accent)' }}>{row.ticker}</td>
                    <td>${row.price.toFixed(2)}</td>
                    <td className={isUp ? 'positive' : 'negative'}>{isUp ? '+' : ''}{row.changePct.toFixed(2)}%</td>
                    <td style={{ color: 'var(--text-secondary)' }}>{fmtVol(row.volume)}</td>
                    <td style={{ color: rsiColor }}>{row.rsi ? row.rsi.toFixed(1) : '—'}</td>
                    <td style={{ color: 'var(--text-secondary)' }}>{fmtMCap(row.marketCap)}</td>
                    <td style={{ color: 'var(--text-muted)', fontSize: 11 }}>{row.sector || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {sortedResults.length === 0 && !isLoading && !error && (
        <div className="loading-center" style={{ minHeight: 150 }}>
          <Filter size={28} style={{ color: 'var(--border-bright)' }} />
          <span>Run a scan to see results</span>
        </div>
      )}
    </div>
  );
}
