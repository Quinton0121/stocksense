import { useEffect, useRef } from 'react';

interface Props {
  data?: any[]; // Keep for compatibility but unused by the widget itself
  drawings?: any[];
  ticker: string;
}

declare global {
  interface Window {
    TradingView: any;
  }
}

export default function ChartView({ ticker }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Clear previous contents
    container.innerHTML = '';

    const script = document.createElement('script');
    script.src = 'https://s3.tradingview.com/tv.js';
    script.async = true;
    script.onload = () => {
      if (window.TradingView) {
        new window.TradingView.widget({
          "autosize": true,
          "symbol": ticker.includes(':') ? ticker : `NASDAQ:${ticker}`,
          "interval": "D",
          "timezone": "Etc/UTC",
          "theme": "dark",
          "style": "1",
          "locale": "en",
          "toolbar_bg": "#080a0f",
          "enable_publishing": false,
          "hide_side_toolbar": false,
          "allow_symbol_change": true,
          "container_id": "tradingview_chart",
          "backgroundColor": "#080a0f",
          "gridColor": "#1e2333"
        });
      }
    };
    container.appendChild(script);

    return () => {
      // Script cleanup if needed, but innerHTML = '' usually suffices for the widget container
    };
  }, [ticker]);

  return (
    <div className="tradingview-wrapper" style={{ width: '100%', height: '100%', position: 'relative' }}>
      <div id="tradingview_chart" ref={containerRef} style={{ width: '100%', height: '100%' }} />
    </div>
  );
}
