import { useState, useCallback } from 'react';
import { Plus, Star, TrendingUp, TrendingDown } from 'lucide-react';
import type { Quote } from '../../lib/api';

interface WatchlistItem {
  ticker: string;
  quote?: Quote;
}

interface Props {
  items: WatchlistItem[];
  activeTicker: string;
  onSelect: (ticker: string) => void;
  onAdd: (ticker: string) => void;
  onRemove: (ticker: string) => void;
}

export default function Watchlist({ items, activeTicker, onSelect, onAdd, onRemove }: Props) {
  const [addInput, setAddInput] = useState('');

  const handleAdd = useCallback(() => {
    const t = addInput.trim().toUpperCase();
    if (t && !items.find(i => i.ticker === t)) {
      onAdd(t);
      setAddInput('');
    }
  }, [addInput, items, onAdd]);

  return (
    <div className="sidebar-section flex-grow">
      <div className="sidebar-header">
        <span><Star size={9} style={{ marginRight: 4 }} />Watchlist</span>
        <span style={{ color: 'var(--text-muted)', fontSize: 10 }}>{items.length}</span>
      </div>
      <div className="watchlist">
        {items.map(item => {
          const q = item.quote;
          const isUp = (q?.change ?? 0) >= 0;
          return (
            <div
              key={item.ticker}
              className={`watchlist-item ${activeTicker === item.ticker ? 'active' : ''}`}
              onClick={() => onSelect(item.ticker)}
              onContextMenu={e => { e.preventDefault(); onRemove(item.ticker); }}
              title="Right-click to remove"
            >
              <div>
                <div className="watchlist-ticker">{item.ticker}</div>
                {q && <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{q.name.substring(0, 16)}</div>}
              </div>
              <div style={{ textAlign: 'right' }}>
                {q && <div className={`watchlist-price ${isUp ? 'positive' : 'negative'}`}>${q.price.toFixed(2)}</div>}
                {q && (
                  <div className={`watchlist-change ${isUp ? 'positive' : 'negative'}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 2 }}>
                    {isUp ? <TrendingUp size={9} /> : <TrendingDown size={9} />}
                    {q.changePct >= 0 ? '+' : ''}{q.changePct.toFixed(2)}%
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {items.length === 0 && (
          <div style={{ padding: '12px', color: 'var(--text-muted)', fontSize: 12, textAlign: 'center' }}>
            Add tickers below
          </div>
        )}
      </div>
      {/* Add ticker input */}
      <div style={{ padding: '8px', borderTop: '1px solid var(--border)', display: 'flex', gap: 6 }}>
        <input
          value={addInput}
          onChange={e => setAddInput(e.target.value.toUpperCase())}
          onKeyDown={e => e.key === 'Enter' && handleAdd()}
          placeholder="Add ticker…"
          style={{
            flex: 1,
            background: 'var(--bg-raised)',
            border: '1px solid var(--border)',
            borderRadius: 6,
            padding: '5px 8px',
            color: 'var(--text-primary)',
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: 12,
            outline: 'none',
          }}
          maxLength={6}
        />
        <button onClick={handleAdd} style={{
          background: 'var(--accent-dim)',
          border: '1px solid rgba(79,142,247,0.3)',
          borderRadius: 6,
          color: 'var(--accent)',
          cursor: 'pointer',
          padding: '0 8px',
          display: 'flex',
          alignItems: 'center',
        }}>
          <Plus size={13} />
        </button>
      </div>
    </div>
  );
}
