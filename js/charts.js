// TradingView Lightweight Charts integration + technical indicators

const { createChart, CrosshairMode, LineStyle } = window.LightweightCharts;

// ── Technical Indicators ────────────────────────────────────────────────────

export function computeEMASeries(candles, period) {
  if (candles.length < period) return [];
  const k = 2 / (period + 1);
  let ema = candles.slice(0, period).reduce((s, c) => s + c.close, 0) / period;
  const result = [{ time: candles[period - 1].time, value: ema }];
  for (let i = period; i < candles.length; i++) {
    ema = candles[i].close * k + ema * (1 - k);
    result.push({ time: candles[i].time, value: ema });
  }
  return result;
}

export function computeLatestEMA(candles, period) {
  const series = computeEMASeries(candles, period);
  return series.length ? series[series.length - 1].value : null;
}

export function computeRSISeries(candles, period = 14) {
  if (candles.length < period + 1) return [];
  const changes = candles.slice(1).map((c, i) => c.close - candles[i].close);

  let avgGain = changes.slice(0, period).reduce((s, c) => s + Math.max(c, 0), 0) / period;
  let avgLoss = changes.slice(0, period).reduce((s, c) => s + Math.max(-c, 0), 0) / period;

  const result = [];
  const rs0 = avgLoss === 0 ? 100 : avgGain / avgLoss;
  result.push({ time: candles[period].time, value: 100 - 100 / (1 + rs0) });

  for (let i = period; i < changes.length; i++) {
    const gain = Math.max(changes[i], 0);
    const loss = Math.max(-changes[i], 0);
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    result.push({ time: candles[i + 1].time, value: 100 - 100 / (1 + rs) });
  }
  return result;
}

export function computeLatestRSI(candles, period = 14) {
  const series = computeRSISeries(candles, period);
  return series.length ? series[series.length - 1].value : null;
}

// ── Chart Manager ───────────────────────────────────────────────────────────

const CHART_OPTS = {
  layout: {
    background: { color: '#0f0f12' },
    textColor: '#666688',
    fontFamily: "'SF Pro Display', -apple-system, BlinkMacSystemFont, sans-serif",
    fontSize: 11,
  },
  grid: {
    vertLines: { color: '#1a1a24' },
    horzLines: { color: '#1a1a24' },
  },
  crosshair: {
    mode: CrosshairMode.Normal,
    vertLine: { color: '#4a9eff44', labelBackgroundColor: '#1a1a22' },
    horzLine: { color: '#4a9eff44', labelBackgroundColor: '#1a1a22' },
  },
  rightPriceScale: { borderColor: '#2a2a3a' },
  timeScale: { borderColor: '#2a2a3a', timeVisible: true, secondsVisible: false },
  handleScroll: true,
  handleScale: true,
};

export class Charts {
  constructor() {
    this.priceChart = null;
    this.rsiChart = null;
    this.series = {};
    this._syncing = false;
    this._resizeObserver = null;
  }

  init() {
    const priceEl = document.getElementById('price-chart');
    const rsiEl = document.getElementById('rsi-chart');

    // Price chart
    this.priceChart = createChart(priceEl, {
      ...CHART_OPTS,
      height: 300,
    });

    // Candlestick series
    this.series.candles = this.priceChart.addCandlestickSeries({
      upColor: '#00c896',
      downColor: '#ff4d6d',
      borderVisible: false,
      wickUpColor: '#00c896',
      wickDownColor: '#ff4d6d',
    });

    // Volume histogram (overlaid, bottom 20%)
    this.series.volume = this.priceChart.addHistogramSeries({
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
    });
    this.priceChart.priceScale('volume').applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });

    // EMA lines
    this.series.ema20 = this.priceChart.addLineSeries({
      color: '#4a9eff',
      lineWidth: 1,
      crosshairMarkerVisible: false,
      lastValueVisible: false,
      priceLineVisible: false,
    });
    this.series.ema50 = this.priceChart.addLineSeries({
      color: '#f7a035',
      lineWidth: 1,
      crosshairMarkerVisible: false,
      lastValueVisible: false,
      priceLineVisible: false,
    });
    this.series.ema200 = this.priceChart.addLineSeries({
      color: '#ff4d6d',
      lineWidth: 1,
      crosshairMarkerVisible: false,
      lastValueVisible: false,
      priceLineVisible: false,
    });

    // RSI chart
    this.rsiChart = createChart(rsiEl, {
      ...CHART_OPTS,
      height: 100,
      rightPriceScale: {
        borderColor: '#2a2a3a',
        scaleMargins: { top: 0.1, bottom: 0.1 },
      },
    });

    this.series.rsi = this.rsiChart.addLineSeries({
      color: '#a78bfa',
      lineWidth: 1.5,
      crosshairMarkerRadius: 3,
    });

    // RSI reference lines
    for (const level of [70, 50, 30]) {
      this.series.rsi.createPriceLine({
        price: level,
        color: level === 70 ? '#ff4d6d44' : level === 30 ? '#00c89644' : '#66668844',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: String(level),
      });
    }

    this._syncCharts();
    this._setupResize(priceEl, rsiEl);
  }

  _syncCharts() {
    const sync = (src, dst) => {
      src.timeScale().subscribeVisibleLogicalRangeChange(range => {
        if (this._syncing) return;
        this._syncing = true;
        dst.timeScale().setVisibleLogicalRange(range);
        this._syncing = false;
      });
    };
    sync(this.priceChart, this.rsiChart);
    sync(this.rsiChart, this.priceChart);
  }

  _setupResize(priceEl, rsiEl) {
    this._resizeObserver = new ResizeObserver(entries => {
      for (const entry of entries) {
        const w = entry.contentRect.width;
        if (w < 10) continue;
        if (entry.target === priceEl) this.priceChart.applyOptions({ width: w });
        if (entry.target === rsiEl) this.rsiChart.applyOptions({ width: w });
      }
    });
    this._resizeObserver.observe(priceEl);
    this._resizeObserver.observe(rsiEl);
  }

  update(candles) {
    if (!candles?.length || !this.priceChart) return;

    // Candles
    this.series.candles.setData(candles);

    // Volume with up/down colors
    this.series.volume.setData(candles.map(c => ({
      time: c.time,
      value: c.volume,
      color: c.close >= c.open ? 'rgba(0, 200, 150, 0.35)' : 'rgba(255, 77, 109, 0.35)',
    })));

    // EMAs
    this.series.ema20.setData(computeEMASeries(candles, 20));
    this.series.ema50.setData(computeEMASeries(candles, 50));
    this.series.ema200.setData(computeEMASeries(candles, 200));

    // RSI
    this.series.rsi.setData(computeRSISeries(candles, 14));

    // Fit content
    this.priceChart.timeScale().fitContent();
    this.rsiChart.timeScale().fitContent();
  }

  destroy() {
    this._resizeObserver?.disconnect();
    this.priceChart?.remove();
    this.rsiChart?.remove();
  }
}
