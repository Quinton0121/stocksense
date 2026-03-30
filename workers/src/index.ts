// StockSense Cloudflare Worker — API proxy
// Routes:
//   GET  /ohlcv?ticker=NVDA&interval=1d&range=3mo
//   GET  /quote?ticker=NVDA
//   GET  /search?q=nvidia
//   GET  /news?ticker=NVDA
//   GET  /screener?rsiMin=0&rsiMax=30
//   GET  /macro
//   POST /gemini  { systemInstruction, context, userMessage, history, teachingMode }
//   POST /paper/trade { ticker, action, price, quantity, tp, sl }
//   GET  /paper/portfolio
//   POST /paper/close { id, exitPrice }

export interface Env {
  GEMINI_API_KEY: string;
  FINNHUB_API_KEY?: string;
  STOCKSENSE_KV: KVNamespace;
  WEBHOOK_SECRET?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}

function err(msg: string, status = 500) {
  return json({ error: msg }, status);
}

// ─── Yahoo Finance OHLCV ───────────────────────────────────────────────────────
async function fetchYahooOHLCV(ticker: string, interval: string, range: string, kv: KVNamespace) {
  const cacheKey = `ohlcv:${ticker}:${interval}:${range}`;
  const cached = await kv.get(cacheKey);
  if (cached) return JSON.parse(cached);

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=${interval}&range=${range}&includePrePost=false`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      'Accept': 'application/json',
    },
    // @ts-ignore
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) throw new Error(`Yahoo Finance error: ${res.status}`);
  const data = await res.json() as any;
  const result = data?.chart?.result?.[0];
  if (!result) throw new Error('No chart data');

  const timestamps: number[] = result.timestamp || [];
  const q = result.indicators?.quote?.[0] || {};
  const ohlcv = timestamps.map((t: number, i: number) => ({
    time: t,
    open: q.open?.[i] ?? 0,
    high: q.high?.[i] ?? 0,
    low: q.low?.[i] ?? 0,
    close: q.close?.[i] ?? 0,
    volume: q.volume?.[i] ?? 0,
  })).filter(d => d.close > 0);

  // Cache: 5min for intraday, 4hr for daily+
  const ttl = interval.includes('m') ? 300 : 14400;
  await kv.put(cacheKey, JSON.stringify(ohlcv), { expirationTtl: ttl });
  return ohlcv;
}

// ─── Yahoo Finance Quote ───────────────────────────────────────────────────────
async function fetchYahooQuote(ticker: string, kv: KVNamespace) {
  const cacheKey = `quote:${ticker}`;
  const cached = await kv.get(cacheKey);
  if (cached) return JSON.parse(cached);

  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=2d`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json' },
    });
    
    if (!res.ok) {
      if (cached) return JSON.parse(cached); // Return stale if available
      throw new Error(`Quote API returned ${res.status}`);
    }

    const data = await res.json() as any;
    const r = data?.chart?.result?.[0];
    const meta = r?.meta || {};

    const quote = {
      ticker: ticker.toUpperCase(),
      name: meta.shortName || meta.longName || ticker,
      price: meta.regularMarketPrice || meta.previousClose || 0,
      change: (meta.regularMarketPrice || 0) - (meta.previousClose || 0),
      changePct: ((meta.regularMarketPrice || 0) - (meta.previousClose || 0)) / (meta.previousClose || 1) * 100,
      volume: meta.regularMarketVolume || 0,
      marketCap: meta.marketCap || undefined,
      peRatio: undefined,
      isStale: false,
    };

    await kv.put(cacheKey, JSON.stringify(quote), { expirationTtl: 60 });
    return quote;
  } catch (e) {
    if (cached) {
      const q = JSON.parse(cached);
      return { ...q, isStale: true };
    }
    throw e;
  }
}

// ─── Yahoo Finance Search ──────────────────────────────────────────────────────
async function searchYahoo(query: string) {
  const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=8&newsCount=0`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json' },
  });
  if (!res.ok) return [];
  const data = await res.json() as any;
  return (data?.quotes || []).slice(0, 8).map((q: any) => ({
    ticker: q.symbol,
    name: q.shortname || q.longname || q.symbol,
    exchange: q.exchange || '',
    type: q.quoteType || 'EQUITY',
  }));
}

// ─── Finnhub News ─────────────────────────────────────────────────────────────
async function fetchFinnhubNews(ticker: string, apiKey: string, kv: KVNamespace) {
  const cacheKey = `news:${ticker}`;
  const cached = await kv.get(cacheKey);
  if (cached) return JSON.parse(cached);

  const to = new Date().toISOString().split('T')[0];
  const from = new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0];
  const url = `https://finnhub.io/api/v1/company-news?symbol=${encodeURIComponent(ticker)}&from=${from}&to=${to}&token=${apiKey}`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const data = await res.json() as any[];

  const news = data.slice(0, 15).map(item => ({
    headline: item.headline,
    source: item.source,
    datetime: new Date(item.datetime * 1000).toLocaleDateString(),
    url: item.url,
    summary: item.summary,
    sentiment: 'neutral', // Extend with sentiment analysis via Workers AI if desired
  }));

  await kv.put(cacheKey, JSON.stringify(news), { expirationTtl: 900 }); // 15min
  return news;
}

// ─── Screener ─────────────────────────────────────────────────────────────────
// S&P 500 subset for screener — we fetch quotes in parallel for filtering
const SP500_SAMPLE = [
  'AAPL','MSFT','NVDA','AMZN','GOOGL','META','BRK-B','TSLA','AVGO','JPM',
  'UNH','V','XOM','MA','JNJ','PG','HD','COST','MRK','ABBV',
  'CVX','BAC','NFLX','CRM','AMD','LIN','ACN','TMO','QCOM','INTC',
  'TXN','DHR','NEE','RTX','AMGN','HON','INTU','AMAT','LOW','SBUX',
  'BLK','GS','MDT','AXP','ISRG','SPGI','BKNG','NOW','SYK','PLD',
  'MO','SO','C','USB','MS','F','GM','DIS','PYPL','UBER',
  'REGN','VRTX','GILD','BSX','CI','ELV','HUM','CVS','WMT','TGT',
];

async function runScreener(filters: Record<string, string>, kv: KVNamespace) {
  // Fetch batch quotes — limit to sample for free tier
  const quotes = await Promise.allSettled(
    SP500_SAMPLE.map(t => fetchYahooQuote(t, kv))
  );

  const results = quotes
    .filter(r => r.status === 'fulfilled')
    .map(r => (r as PromiseFulfilledResult<any>).value);

  // Apply filters
  return results.filter(q => {
    if (filters.rsiMin || filters.rsiMax) {
      // RSI requires OHLCV — for screener we skip RSI filter in free mode
      // (would require fetching per-ticker OHLCV — too many requests)
    }
    if (filters.changeMin && q.changePct < Number(filters.changeMin)) return false;
    if (filters.changeMax && q.changePct > Number(filters.changeMax)) return false;
    if (filters.volumeMin && q.volume < Number(filters.volumeMin)) return false;
    return true;
  }).map(q => ({
    ticker: q.ticker,
    name: q.name,
    price: q.price,
    change: q.change,
    changePct: q.changePct,
    volume: q.volume,
    marketCap: q.marketCap,
    rsi: undefined,
    sector: undefined,
  }));
}

// ─── Gemini ───────────────────────────────────────────────────────────────────
async function callGemini(body: { systemInstruction: string; context: string; userMessage: string; history: any[]; }, apiKey: string) {
  const contents = [
    ...body.history.map((h: any) => ({ role: h.role, parts: [{ text: h.content }] })),
    {
      role: 'user',
      parts: [{ text: `${body.context}\n\n---\n\nUser message: ${body.userMessage}` }],
    },
  ];

  console.log(`[Worker] Calling Gemini (2.5 Flash) for ${body.userMessage.slice(0, 50)}...`);

  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: body.systemInstruction }] },
      contents,
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 4096,
        // responseMimeType: 'application/json', // REMOVED for better stability
      },
    }),
    // @ts-ignore
    signal: AbortSignal.timeout(25000), 
  });

  console.log(`[Worker] Gemini Response Status: ${res.status}`);

  if (!res.ok) {
    let message = res.statusText;
    try {
      const errData = await res.json() as any;
      console.error(`[Worker] Gemini Error Body:`, JSON.stringify(errData));
      message = errData?.error?.message || message;
    } catch { /* ignore parse error */ }
    throw new Error(`Gemini API Error: ${message}`);
  }

  const data = await res.json() as any;
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Empty Gemini response');
  return text;
}

// ─── Macro ────────────────────────────────────────────────────────────────────
const MACRO_TICKERS = [
  { key: 'vix', ticker: '^VIX', label: 'VIX' },
  { key: 'dxy', ticker: 'DX-Y.NYB', label: 'DXY' },
  { key: 'tnx', ticker: '^TNX', label: '10Y Yield' },
  { key: 'gold', ticker: 'GC=F', label: 'Gold' },
  { key: 'oil', ticker: 'CL=F', label: 'Oil (WTI)' },
  { key: 'spy', ticker: 'SPY', label: 'S&P 500' },
  { key: 'qqq', ticker: 'QQQ', label: 'NASDAQ 100' },
];

async function fetchMacro(kv: KVNamespace) {
  const results = await Promise.allSettled(MACRO_TICKERS.map(m => fetchYahooQuote(m.ticker, kv)));
  return results.map((r, i) => {
    const m = MACRO_TICKERS[i];
    if (r.status === 'rejected') return { key: m.key, label: m.label, value: 0, change: 0, changePct: 0 };
    return { key: m.key, label: m.label, value: r.value.price, change: r.value.change, changePct: r.value.changePct };
  });
}

// ─── Paper Trading ────────────────────────────────────────────────────────────
interface PaperTrade {
  id: string;
  ticker: string;
  action: 'BUY' | 'SELL';
  price: number;
  quantity: number;
  tp?: number;
  sl?: number;
  timestamp: number;
  status: 'OPEN' | 'CLOSED';
  exitPrice?: number;
  exitTimestamp?: number;
}

async function saveTrade(trade: PaperTrade, kv: KVNamespace) {
  await kv.put(`trade:${trade.id}`, JSON.stringify(trade));
}

async function getPortfolio(kv: KVNamespace): Promise<PaperTrade[]> {
  const list = await kv.list({ prefix: 'trade:' });
  const trades = await Promise.all(
    list.keys.map(async (k) => {
      const val = await kv.get(k.name);
      return val ? JSON.parse(val) : null;
    })
  );
  return trades.filter(t => t !== null).sort((a, b) => b.timestamp - a.timestamp);
}

async function sendTelegramMessage(text: string, token: string, chatId: string) {
  const url = `https://api.telegram.org/bot${token}/sendMessage`;
  await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'Markdown' }),
  });
}

// ─── Router ───────────────────────────────────────────────────────────────────
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });

    const url = new URL(request.url);
    let path = url.pathname;
    const params = url.searchParams;

    // Handle /api/ prefix if present
    if (path.startsWith('/api/')) path = path.replace('/api/', '/');
    if (path.startsWith('/api')) path = path.replace('/api', '/');

    try {
      // Root / Health Check
      if (path === '/' || path === '') {
        return json({ status: 'live', message: 'StockSense Worker is running' });
      }

      // OHLCV
      if (path === '/ohlcv') {
        const ticker = params.get('ticker') || 'SPY';
        const interval = params.get('interval') || '1d';
        const range = params.get('range') || '3mo';
        const data = await fetchYahooOHLCV(ticker, interval, range, env.STOCKSENSE_KV);
        return json(data);
      }

      // Quote
      if (path === '/quote') {
        const ticker = params.get('ticker') || 'SPY';
        const data = await fetchYahooQuote(ticker, env.STOCKSENSE_KV);
        return json(data);
      }

      // Search
      if (path === '/search') {
        const q = params.get('q') || '';
        const results = await searchYahoo(q);
        return json(results);
      }

      // News
      if (path === '/news') {
        const ticker = params.get('ticker') || 'SPY';
        if (!env.FINNHUB_API_KEY) return json([]); // graceful degradation
        const news = await fetchFinnhubNews(ticker, env.FINNHUB_API_KEY, env.STOCKSENSE_KV);
        return json(news);
      }

      // Screener
      if (path === '/screener') {
        const filters: Record<string, string> = {};
        params.forEach((v, k) => { filters[k] = v; });
        const results = await runScreener(filters, env.STOCKSENSE_KV);
        return json(results);
      }

      // Macro
      if (path === '/macro') {
        const data = await fetchMacro(env.STOCKSENSE_KV);
        return json(data);
      }

      // Gemini
      if (path === '/gemini' && request.method === 'POST') {
        if (!env.GEMINI_API_KEY) return err('GEMINI_API_KEY not configured', 503);
        const body = await request.json() as any;
        const response = await callGemini(body, env.GEMINI_API_KEY);
        return json({ response });
      }

      // Paper Trading: Submit Trade
      if (path === '/paper/trade' && request.method === 'POST') {
        const body = await request.json() as any;
        const trade: PaperTrade = {
          id: crypto.randomUUID(),
          ticker: body.ticker.toUpperCase(),
          action: body.action,
          price: Number(body.price),
          quantity: Number(body.quantity || 1),
          tp: body.tp ? Number(body.tp) : undefined,
          sl: body.sl ? Number(body.sl) : undefined,
          timestamp: Date.now(),
          status: 'OPEN',
        };
        await saveTrade(trade, env.STOCKSENSE_KV);
        return json({ success: true, trade });
      }

      // Paper Trading: Get Portfolio
      if (path === '/paper/portfolio' && request.method === 'GET') {
        const portfolio = await getPortfolio(env.STOCKSENSE_KV);
        return json(portfolio);
      }

      // Paper Trading: Close Trade
      if (path === '/paper/close' && request.method === 'POST') {
        const body = await request.json() as any;
        const tradeStr = await env.STOCKSENSE_KV.get(`trade:${body.id}`);
        if (!tradeStr) return err('Trade not found', 404);
        
        const trade = JSON.parse(tradeStr) as PaperTrade;
        trade.status = 'CLOSED';
        trade.exitPrice = Number(body.exitPrice);
        trade.exitTimestamp = Date.now();
        await saveTrade(trade, env.STOCKSENSE_KV);
        return json({ success: true, trade });
      }

      // TradingView Webhook
      if (path === '/webhook' && request.method === 'POST') {
        const body = await request.json() as any;
        
        // Simple Secret Check
        const secret = env.WEBHOOK_SECRET || 'changeme';
        if (body.secret !== secret) return err('Unauthorized Webhook', 401);

        const systemInstruction = `You are a TradingView Signal Narrator. 
Analyze the technical data from the TradingView alert and provide a professional, concise 2-3 sentence strategic rationale.
Use the Cantonese 'Professional Expert' tone requested previously.
Mention specific levels (Price, RSI, etc.) provided in the JSON.`;

        const context = "TradingView Signal Alert.";
        const userMessage = JSON.stringify(body);

        const narrative = await callGemini({ systemInstruction, context, userMessage, history: [] }, env.GEMINI_API_KEY);

        // ─── Log to KV for History ───────────────────────────────────────────
        const signalId = crypto.randomUUID();
        const signalLog = {
          id: signalId,
          ticker: body.ticker,
          price: body.price,
          narrative,
          data: body,
          timestamp: Date.now()
        };
        await env.STOCKSENSE_KV.put(`signal:${signalId}`, JSON.stringify(signalLog));

        // Send to Telegram if configured
        if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
          const msg = `🔔 *TV Signal: ${body.ticker}*\n\n${narrative}\n\nPrice: $${body.price}`;
          await sendTelegramMessage(msg, env.TELEGRAM_BOT_TOKEN, env.TELEGRAM_CHAT_ID);
        }

        return json({ success: true, narrative });
      }

      return err('Not found', 404);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Internal error';
      console.error(`[Worker Error] ${path}:`, msg);
      return err(msg);
    }
  },
};
