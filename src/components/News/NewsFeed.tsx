import { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { fetchNews, type NewsItem } from '../../lib/api';

interface Props {
  ticker: string;
}

export default function NewsFeed({ ticker }: Props) {
  const [news, setNews] = useState<NewsItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!ticker) return;
    setIsLoading(true);
    fetchNews(ticker)
      .then(setNews)
      .catch(() => setNews([]))
      .finally(() => setIsLoading(false));
  }, [ticker]);

  if (isLoading) return (
    <div className="loading-center" style={{ minHeight: 120 }}>
      <div className="spinner" />
      <span>Loading news…</span>
    </div>
  );

  if (news.length === 0) return (
    <div className="loading-center" style={{ minHeight: 120, color: 'var(--text-muted)', fontSize: 12 }}>
      No recent news for {ticker}
    </div>
  );

  return (
    <div className="news-feed">
      {news.map((item, i) => (
        <a
          key={i}
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className="news-item"
          style={{ textDecoration: 'none' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <div className="news-headline">{item.headline}</div>
            <ExternalLink size={11} style={{ color: 'var(--text-muted)', flexShrink: 0, marginTop: 2 }} />
          </div>
          <div className="news-meta">
            <span className={`sentiment-badge ${item.sentiment || 'neutral'}`}>
              {item.sentiment || 'neutral'}
            </span>
            <span>{item.source}</span>
            <span>·</span>
            <span>{item.datetime}</span>
          </div>
          {item.summary && (
            <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5, marginTop: 2 }}>
              {item.summary.substring(0, 120)}…
            </div>
          )}
        </a>
      ))}
    </div>
  );
}
