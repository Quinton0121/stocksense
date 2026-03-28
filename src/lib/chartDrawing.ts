// Chart drawing abstractions for Gemini-issued drawing commands

export type DrawingCommand =
  | { type: 'hline'; price: number; color: string; label: string; lineStyle?: 'solid' | 'dashed' | 'dotted' }
  | { type: 'zone'; priceLow: number; priceHigh: number; color: string; label: string }
  | { type: 'arrow'; time: number; price: number; direction: 'up' | 'down'; label: string; color: string }
  | { type: 'label'; time: number; price: number; text: string }
  | { type: 'marker'; time: number; position: 'aboveBar' | 'belowBar'; shape: 'circle' | 'square' | 'arrowUp' | 'arrowDown'; text?: string; color: string; size?: number };

export type AppAction =
  | { type: 'set_timeframe'; value: string }
  | { type: 'navigate'; ticker: string }
  | { type: 'add_indicator'; name: string }
  | { type: 'add_to_watchlist'; ticker: string };

export interface GeminiResponse {
  message: string;
  drawings: DrawingCommand[];
  actions: AppAction[];
}

export function parseGeminiResponse(raw: string): GeminiResponse {
  // Try to extract JSON from the response (Gemini sometimes wraps in ```json blocks)
  let jsonStr = raw.trim();
  const jsonMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (jsonMatch) jsonStr = jsonMatch[1].trim();

  // Try direct parse first
  try {
    const parsed = JSON.parse(jsonStr);
    return {
      message: parsed.message || '',
      drawings: Array.isArray(parsed.drawings) ? parsed.drawings : [],
      actions: Array.isArray(parsed.actions) ? parsed.actions : [],
    };
  } catch {
    // Fallback: return the raw text as a message with no drawings/actions
    return { message: raw, drawings: [], actions: [] };
  }
}
