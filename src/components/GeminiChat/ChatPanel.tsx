import { useState, useRef, useEffect, useCallback } from 'react';
import { Send, Sparkles, BookOpen, X, Trash2 } from 'lucide-react';
import type { AppState } from '../../lib/serializer';
import { buildGeminiPayload } from '../../lib/serializer';
import { parseGeminiResponse, type DrawingCommand, type AppAction } from '../../lib/chartDrawing';
import { callGemini, extractTradeFromChat, submitPaperTrade } from '../../lib/api';
import type { OHLCV } from '../../lib/indicators';
import { TrendingUp, CheckCircle } from 'lucide-react';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  drawings?: DrawingCommand[];
  actions?: AppAction[];
  timestamp: Date;
}

interface Props {
  appState: AppState;
  data: OHLCV[];
  onClose: () => void;
  onDrawings: (drawings: DrawingCommand[]) => void;
  onAction: (action: AppAction) => void;
  onClearDrawings: () => void;
  hasDrawings: boolean;
}

// Simple markdown renderer
function renderMarkdown(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/^### (.*$)/gm, '<h4>$1</h4>')
    .replace(/^## (.*$)/gm, '<h3>$1</h3>')
    .replace(/^# (.*$)/gm, '<h2>$1</h2>')
    .replace(/^\- (.*$)/gm, '<li>$1</li>')
    .replace(/\n/g, '<br/>');
}

const QUICK_PROMPTS = [
  'Analyze this chart',
  'Find support & resistance',
  'Bull case vs bear case',
  'What should I watch for?',
  'Explain the current trend',
];

export default function GeminiChat({ appState, data, onClose, onDrawings, onAction, onClearDrawings, hasDrawings }: Props) {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: '0',
      role: 'assistant',
      content: `Hey! I'm your **StockSense AI** co-pilot. I can see everything in the app — the current chart, indicators, news, and your watchlist.\n\nAsk me to **analyze the chart**, **find key levels**, **explain patterns**, or type something like *"switch to weekly view"* to let me control the app.\n\nTurn on **Teaching Mode** for detailed step-by-step explanations.`,
      timestamp: new Date(),
    },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isExtracting, setIsExtracting] = useState<string | null>(null); // messageId being extracted
  const [teachingMode, setTeachingMode] = useState(false);
  const [history, setHistory] = useState<Array<{ role: 'user' | 'model'; content: string }>>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = useCallback(async (text: string) => {
    if (!text.trim() || isLoading) return;

    const userMsg: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: text.trim(),
      timestamp: new Date(),
    };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);

    try {
      const payload = buildGeminiPayload(appState, text.trim(), history, teachingMode, data);
      const rawResponse = await callGemini({ ...payload, teachingMode });
      const parsed = parseGeminiResponse(rawResponse);

      const assistantMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: parsed.message,
        drawings: parsed.drawings,
        actions: parsed.actions,
        timestamp: new Date(),
      };
      setMessages(prev => [...prev, assistantMsg]);

      // Apply drawings
      if (parsed.drawings.length > 0) onDrawings(parsed.drawings);

      // Execute actions
      for (const action of parsed.actions) onAction(action);

      // Update history
      setHistory(prev => [
        ...prev,
        { role: 'user' as const, content: text.trim() },
        { role: 'model' as const, content: parsed.message },
      ].slice(-20)); // keep last 10 exchanges

    } catch (err) {
      const errMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: `**Error**: ${err instanceof Error ? err.message : 'Failed to reach Gemini. Check that VITE_WORKER_URL is set and the worker is running.'}`,
        timestamp: new Date(),
      };
      setMessages(prev => [...prev, errMsg]);
    } finally {
      setIsLoading(false);
    }
  }, [appState, data, history, teachingMode, isLoading, onDrawings, onAction]);

  const handlePaperTrade = async (msgId: string, content: string) => {
    setIsExtracting(msgId);
    try {
      const trade = await extractTradeFromChat(content);
      if (trade) {
        // Automatically submit with quantity 1 for now
        await submitPaperTrade({ ...trade, quantity: 1 });
        setMessages(prev => prev.map(m => m.id === msgId ? { ...m, tradeSubmitted: true } : m));
        // Trigger a global event to refresh portfolio if needed
        window.dispatchEvent(new CustomEvent('portfolioUpdate'));
      } else {
        alert("No clear trade signal found in this message.");
      }
    } catch (err) {
      console.error("Paper trade failed:", err);
      alert("Failed to process paper trade.");
    } finally {
      setIsExtracting(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  return (
    <div className="chat-panel">
      {/* Header */}
      <div className="chat-header">
        <Sparkles size={14} style={{ color: 'var(--purple)' }} />
        <span className="chat-header-title">StockSense AI</span>
        <span className="chat-context-pill">👁 Seeing {appState.ticker}</span>
        <button
          className={`teaching-toggle ${teachingMode ? 'active' : ''}`}
          onClick={() => setTeachingMode(!teachingMode)}
          title="Teaching Mode — verbose explanations"
        >
          <BookOpen size={10} />
          TEACH
        </button>
        {hasDrawings && (
          <button className="clear-drawings-btn" onClick={onClearDrawings} title="Clear all AI drawings">
            <Trash2 size={10} /> Clear
          </button>
        )}
        <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', marginLeft: 4 }}>
          <X size={14} />
        </button>
      </div>

      {/* Messages */}
      <div className="chat-messages">
        {messages.map(msg => (
          <div key={msg.id} className="chat-message">
            <span className="message-role">{msg.role === 'user' ? 'You' : 'StockSense AI'}</span>
            <div className={`message-bubble ${msg.role === 'user' ? 'user' : 'assistant'}`}>
              {msg.role === 'assistant' ? (
                <div dangerouslySetInnerHTML={{ __html: renderMarkdown(msg.content) }} />
              ) : (
                msg.content
              )}
              {msg.drawings && msg.drawings.length > 0 && (
                <div className="drawing-badge">
                  ✏️ {msg.drawings.length} drawing{msg.drawings.length !== 1 ? 's' : ''} added to chart
                </div>
              )}
              {msg.actions && msg.actions.length > 0 && (
                <div className="drawing-badge" style={{ background: 'var(--accent-dim)', color: 'var(--accent)' }}>
                  ⚡ {msg.actions.map(a => a.type).join(', ')}
                </div>
              )}

              {msg.role === 'assistant' && msg.id !== '0' && (
                <div className="message-footer" style={{ marginTop: 8, display: 'flex', justifyContent: 'flex-end' }}>
                  { (msg as any).tradeSubmitted ? (
                    <div className="trade-status-badge">
                      <CheckCircle size={10} /> Trade Submitted
                    </div>
                  ) : (
                    <button 
                      className="paper-trade-btn" 
                      onClick={() => handlePaperTrade(msg.id, msg.content)}
                      disabled={isExtracting !== null}
                    >
                      {isExtracting === msg.id ? (
                        <div className="spinner" style={{ width: 10, height: 10, borderWidth: 1 }} />
                      ) : (
                        <TrendingUp size={10} />
                      )}
                      Paper Trade
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}

        {isLoading && (
          <div className="chat-message">
            <span className="message-role">StockSense AI</span>
            <div className="typing-indicator">
              <div className="typing-dot" />
              <div className="typing-dot" />
              <div className="typing-dot" />
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Quick prompts */}
      {messages.length < 3 && (
        <div style={{ padding: '8px 12px', display: 'flex', flexWrap: 'wrap', gap: 6, borderTop: '1px solid var(--border)' }}>
          {QUICK_PROMPTS.map(p => (
            <button
              key={p}
              onClick={() => sendMessage(p)}
              style={{
                padding: '4px 10px',
                background: 'var(--bg-raised)',
                border: '1px solid var(--border)',
                borderRadius: 20,
                color: 'var(--text-secondary)',
                fontSize: 11,
                cursor: 'pointer',
                transition: 'all 0.15s',
              }}
              onMouseOver={e => (e.currentTarget.style.borderColor = 'var(--accent)')}
              onMouseOut={e => (e.currentTarget.style.borderColor = 'var(--border)')}
            >
              {p}
            </button>
          ))}
        </div>
      )}

      {/* Input */}
      <div className="chat-input-area">
        <div className="chat-input-wrap">
          <textarea
            ref={inputRef}
            className="chat-input"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask about this chart… (Enter to send)"
            rows={1}
            disabled={isLoading}
          />
        </div>
        <button
          className="chat-send-btn"
          onClick={() => sendMessage(input)}
          disabled={isLoading || !input.trim()}
        >
          <Send size={14} />
        </button>
      </div>
    </div>
  );
}
