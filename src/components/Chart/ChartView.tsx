import { useEffect, useRef } from 'react';
import {
  createChart,
  type IChartApi,
  type ISeriesApi,
  type Time,
  LineStyle,
  CrosshairMode,
} from 'lightweight-charts';
import type { OHLCV } from '../../lib/indicators';
import { calcEMA, calcBollingerBands, detectSignals } from '../../lib/indicators';
import type { DrawingCommand } from '../../lib/chartDrawing';

interface Props {
  data: OHLCV[];
  drawings: DrawingCommand[];
  showRSI?: boolean;
  showMACD?: boolean;
  showBB?: boolean;
  showEMA20?: boolean;
  showEMA50?: boolean;
  showEMA200?: boolean;
  onNewDrawings?: () => void;
}

const UP_COLOR = '#26d9a3';
const DOWN_COLOR = '#ef5350';

export default function ChartView({ data, drawings, showBB, showEMA20, showEMA50, showEMA200, onNewDrawings }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const drawingSeriesRef = useRef<ISeriesApi<'Line'>[]>([]);
  const resizeObserverRef = useRef<ResizeObserver | null>(null);

  // Initialize or update chart
  useEffect(() => {
    if (!containerRef.current || data.length === 0) return;

    if (chartRef.current) {
      chartRef.current.remove();
      chartRef.current = null;
    }

    const container = containerRef.current;
    const chart = createChart(container, {
      layout: {
        background: { color: '#080a0f' },
        textColor: '#8892a4',
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: '#1e2333' },
        horzLines: { color: '#1e2333' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: '#2a3048', width: 1, style: LineStyle.Dashed },
        horzLine: { color: '#2a3048', width: 1, style: LineStyle.Dashed },
      },
      rightPriceScale: {
        borderColor: '#1e2333',
        scaleMargins: { top: 0.06, bottom: 0.06 },
      },
      timeScale: {
        borderColor: '#1e2333',
        timeVisible: true,
        secondsVisible: false,
      },
      handleScroll: { mouseWheel: true, pressedMouseMove: true },
      handleScale: { mouseWheel: true, pinch: true },
    });

    chartRef.current = chart;

    // ── Candlestick series ──────────────────────────────────────────────────
    const candleSeries = chart.addCandlestickSeries({
      upColor: UP_COLOR,
      downColor: DOWN_COLOR,
      borderUpColor: UP_COLOR,
      borderDownColor: DOWN_COLOR,
      wickUpColor: UP_COLOR,
      wickDownColor: DOWN_COLOR,
    });
    
    candleSeries.setData(data.map(d => ({
      time: (d.time) as Time,
      open: d.open,
      high: d.high,
      low: d.low,
      close: d.close,
    })));

    // ── Volume ──────────────────────────────────────────────────────────────
    const volumeSeries = chart.addHistogramSeries({
      color: '#26d9a3',
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
    });
    chart.priceScale('volume').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    volumeSeries.setData(data.map(d => ({
      time: (d.time) as Time,
      value: d.volume,
      color: d.close >= d.open ? 'rgba(38,217,163,0.25)' : 'rgba(239,83,80,0.25)',
    })));

    // ── EMA 20 ──────────────────────────────────────────────────────────────
    if (showEMA20) {
      const ema20 = calcEMA(data, 20);
      const ema20Series = chart.addLineSeries({ color: '#f7c948', lineWidth: 1, title: 'EMA20', priceLineVisible: false, lastValueVisible: false });
      ema20Series.setData(ema20.map(d => ({ time: d.time as Time, value: d.value })));
    }

    // ── EMA 50 ──────────────────────────────────────────────────────────────
    if (showEMA50) {
      const ema50 = calcEMA(data, 50);
      const ema50Series = chart.addLineSeries({ color: '#4f8ef7', lineWidth: 1, title: 'EMA50', priceLineVisible: false, lastValueVisible: false });
      ema50Series.setData(ema50.map(d => ({ time: d.time as Time, value: d.value })));
    }

    // ── EMA 200 ─────────────────────────────────────────────────────────────
    if (showEMA200) {
      const ema200 = calcEMA(data, 200);
      const ema200Series = chart.addLineSeries({ color: '#a78bfa', lineWidth: 2, title: 'EMA200', priceLineVisible: false, lastValueVisible: false });
      ema200Series.setData(ema200.map(d => ({ time: d.time as Time, value: d.value })));
    }

    // ── Bollinger Bands ─────────────────────────────────────────────────────
    if (showBB) {
      const bb = calcBollingerBands(data);
      const bbUpper = chart.addLineSeries({ color: 'rgba(79,142,247,0.5)', lineWidth: 1, title: 'BB Upper', priceLineVisible: false, lastValueVisible: false });
      const bbMid = chart.addLineSeries({ color: 'rgba(79,142,247,0.3)', lineWidth: 1, lineStyle: LineStyle.Dashed, title: 'BB Mid', priceLineVisible: false, lastValueVisible: false });
      const bbLower = chart.addLineSeries({ color: 'rgba(79,142,247,0.5)', lineWidth: 1, title: 'BB Lower', priceLineVisible: false, lastValueVisible: false });
      bbUpper.setData(bb.map(d => ({ time: d.time as Time, value: d.upper })));
      bbMid.setData(bb.map(d => ({ time: d.time as Time, value: d.middle })));
      bbLower.setData(bb.map(d => ({ time: d.time as Time, value: d.lower })));
    }

    // ── Signal markers ──────────────────────────────────────────────────────
    if (data.length >= 50) {
      const signals = detectSignals(data);
      const markerData = signals.slice(-20).map(s => ({
        time: s.time as Time,
        position: (s.type === 'oversold' || s.type === 'golden_cross' || s.type === 'macd_bullish') ? 'belowBar' as const : 'aboveBar' as const,
        color: (s.type === 'oversold' || s.type === 'golden_cross' || s.type === 'macd_bullish') ? UP_COLOR : DOWN_COLOR,
        shape: (s.type === 'oversold' || s.type === 'golden_cross' || s.type === 'macd_bullish') ? 'arrowUp' as const : 'arrowDown' as const,
        text: s.label,
        size: 1,
      }));
      candleSeries.setMarkers(markerData);
    }

    // Resize observer
    const ro = new ResizeObserver(() => {
      if (containerRef.current && chartRef.current) {
        chartRef.current.applyOptions({
          width: containerRef.current.clientWidth,
          height: containerRef.current.clientHeight,
        });
      }
    });
    ro.observe(container);
    resizeObserverRef.current = ro;

    chart.timeScale().fitContent();

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, [data, showEMA20, showEMA50, showEMA200, showBB]);

  // Apply drawings from Gemini
  useEffect(() => {
    if (!chartRef.current || drawings.length === 0 || data.length === 0) return;

    // Remove old drawing series
    drawingSeriesRef.current.forEach(s => {
      try { chartRef.current?.removeSeries(s); } catch { /* already removed */ }
    });
    drawingSeriesRef.current = [];

    for (const cmd of drawings) {
      if (cmd.type === 'hline') {
        const series = chartRef.current.addLineSeries({
          color: cmd.color,
          lineWidth: 1,
          lineStyle: cmd.lineStyle === 'dashed' ? LineStyle.Dashed : cmd.lineStyle === 'dotted' ? LineStyle.Dotted : LineStyle.Solid,
          title: cmd.label,
          priceLineVisible: false,
          lastValueVisible: true,
          crosshairMarkerVisible: false,
        });
        series.setData([
          { time: data[0].time as Time, value: cmd.price },
          { time: data[data.length - 1].time as Time, value: cmd.price },
        ]);
        drawingSeriesRef.current.push(series);
      } else if (cmd.type === 'zone') {
        const upper = chartRef.current.addLineSeries({
          color: cmd.color,
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          title: cmd.label,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        });
        upper.setData([
          { time: data[0].time as Time, value: cmd.priceHigh },
          { time: data[data.length - 1].time as Time, value: cmd.priceHigh },
        ]);
        const lower = chartRef.current.addLineSeries({
          color: cmd.color,
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        });
        lower.setData([
          { time: data[0].time as Time, value: cmd.priceLow },
          { time: data[data.length - 1].time as Time, value: cmd.priceLow },
        ]);
        drawingSeriesRef.current.push(upper, lower);
      }
    }

    onNewDrawings?.();
  }, [drawings, data, onNewDrawings]);

  return <div ref={containerRef} className="chart-canvas" style={{ width: '100%', height: '100%' }} />;
}
