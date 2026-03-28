import { useMemo } from 'react';
import { Zap, Newspaper, AlertCircle, Info } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import type { AppState } from '../../lib/serializer';
import type { OHLCV } from '../../lib/indicators';

interface Props {
  appState: AppState;
  data: OHLCV[];
  aiAnalysis?: string;
  isLoading?: boolean;
}

export default function SignalDecoder({ appState, aiAnalysis, isLoading }: Props) {
  const { indicators, ticker, news } = appState;

  const signal = useMemo(() => {
    if (!indicators) return { label: '中性 (Neutral)', color: 'var(--text-secondary)', icon: <Info size={16} /> };
    if (indicators.rsiSignal === 'oversold' || indicators.macdSignal?.includes('bullish')) {
      return { label: '看好 (BULLISH)', color: 'var(--green)', icon: <Zap size={16} /> };
    }
    if (indicators.rsiSignal === 'overbought' || indicators.macdSignal?.includes('bearish')) {
      return { label: '看淡 (BEARISH)', color: 'var(--red)', icon: <AlertCircle size={16} /> };
    }
    return { label: '橫行 (CONSOLIDATING)', color: 'var(--yellow)', icon: <Info size={16} /> };
  }, [indicators]);

  return (
    <div className="signal-decoder" style={{ fontFamily: "'Inter', 'Segoe UI', 'Microsoft JhengHei', sans-serif" }}>
      <div className="decoder-header">
        <div className="decoder-title">
          <Zap size={16} style={{ color: 'var(--purple)' }} />
          <span>市場敘事解碼：{ticker}</span>
        </div>
        <div className="signal-badge" style={{ backgroundColor: `${signal.color}15`, color: signal.color, border: `1px solid ${signal.color}30` }}>
          {signal.icon}
          {signal.label}
        </div>
      </div>

      <div className="decoder-content">
        {isLoading ? (
          <div className="decoder-skeleton">
            <div className="skeleton-line" />
            <div className="skeleton-line" />
            <div className="skeleton-line short" />
          </div>
        ) : (
          <div className="decoder-narrative">
            <div className="narrative-section">
              <h3>【AI 解碼故事】</h3>
              <div className="markdown-content">
                <ReactMarkdown>
                  {aiAnalysis || `正在為 ${ticker} 進行大數據分析...`}
                </ReactMarkdown>
              </div>
            </div>

            <div className="indicator-grid">
              {/* RSI Translation */}
              <div className="decode-card">
                <div className="card-header">
                  <span className="card-label">RSI 走勢翻譯</span>
                  <span className={`card-value ${indicators?.rsiSignal === 'oversold' ? 'positive' : indicators?.rsiSignal === 'overbought' ? 'negative' : ''}`}>
                    {indicators?.rsi || 'N/A'}
                  </span>
                </div>
                <p className="card-explanation">
                  {indicators?.rsiSignal === 'oversold' ? 
                    "目前市場極度恐慌，超賣情況嚴重。過往經驗顯示呢個水平容易出現技術性反彈，係買家搵低位分段吸納嘅時機。" :
                    indicators?.rsiSignal === 'overbought' ?
                    "現時市場情緒過於樂觀，指標已經入咗超買區。升勢可能已經透支，回吐壓力正喺度增加，建議保持警惕。" :
                    "目前買賣動力相對平衡，暫時未見明顯嘅超買或超賣單邊訊號，股價趨向橫行整固。"
                  }
                </p>
              </div>

              {/* MACD Translation */}
              <div className="decode-card">
                <div className="card-header">
                  <span className="card-label">MACD 動力解碼</span>
                  <span className={`card-value ${indicators?.macdSignal?.includes('bullish') ? 'positive' : 'negative'}`}>
                    {indicators?.macdSignal?.includes('bullish') ? '看好' : '看淡'}
                  </span>
                </div>
                <p className="card-explanation">
                  {indicators?.macdSignal === 'bullish_cross' ?
                    "出現「黃金交叉」！多頭動力正在爆發，股價開始轉勢向上，有望展開新一輪升浪。" :
                    indicators?.macdSignal === 'bearish_cross' ?
                    "出現「死亡交叉」！升勢明顯受阻，空頭正全面掌控局勢，短期內股價回調壓力較大。" :
                    indicators?.macdSignal === 'bullish' ?
                    "向上動力維持穩定，趨勢仍然健康。只要守住支持位，股價有機會繼續震盪上行。" :
                    "下跌趨勢仲未見到底，沽盤壓力持續。目前唔建議盲目撈底，建議靜待轉勢訊號。"
                  }
                </p>
              </div>
            </div>

            {/* News Catalyst */}
            <div className="news-catalyst">
              <div className="catalyst-header">
                <Newspaper size={14} />
                <span>新聞催化劑 (Catalyst Correlation)</span>
              </div>
              <div className="catalyst-list">
                {news && news.length > 0 ? (
                  news.slice(0, 3).map((n, i) => (
                    <div key={i} className="catalyst-item">
                      <div className="catalyst-meta">
                        <span className="news-ref-badge">[{i + 1}]</span>
                        <span className={`sentiment-dot ${n.sentiment === 'positive' ? 'up' : n.sentiment === 'negative' ? 'down' : ''}`} />
                        {n.source}
                      </div>
                      <div className="catalyst-headline">{n.headline}</div>
                    </div>
                  ))
                ) : (
                  <p className="no-catalyst">暫時未搵到相關新聞。股價變動可能係純技術性因素或者受宏觀市場影響。</p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="decoder-footer">
        <button className="ask-ai-btn" onClick={() => window.dispatchEvent(new CustomEvent('openGemini'))}>
          <Zap size={12} />
          幫我分析點解會咁行
        </button>
      </div>
    </div>
  );
}
