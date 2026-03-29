# Trading Strategy: The "Alpha Brain" Rules

These rules define how the AI should label historical data. Change these rules to change how the AI "learns" to trade.

## Rule Set 1: Technical Mean Reversion (The "Oversold" Bounce)
- **Condition**: RSI < 30 (Oversold)
- **News Catalyst**: Sentiment MUST be Neutral or Positive (No "Bad News" during the dip).
- **Target**: 3% gain in 2 days.
- **Label**: BUY

## Rule Set 2: The "Death Drop" (Risk Management)
- **Condition**: Price drops > 2% on High Volume (> 1.5x average).
- **News Catalyst**: Sentiment is Negative.
- **Label**: SELL / AVOID

## Rule Set 3: News Breakout
- **Condition**: News Sentiment is "Euphoric" (+0.8 or higher).
- **Technical**: MACD Bullish Cross.
- **Label**: BUY (Momentum)

---

### Strategy Notes for User:
-   **Window Size**: 30 days of context.
-   **Decision Marker**: What the AI should have done *at the end of the 30-day window*.
-   **Lookahead**: 3-5 days of future price action is used to "Verify" if the rule was actually profitable.
