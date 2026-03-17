import yahooFinance from 'yahoo-finance2';

const RANGE_CONFIG = {
  '1d':  { interval: '5m',  days: 2 },
  '5d':  { interval: '30m', days: 7 },
  '1mo': { interval: '1d',  days: 32 },
  '3mo': { interval: '1d',  days: 95 },
  '1y':  { interval: '1wk', days: 370 },
};

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');

  const { ticker, range = '1mo' } = req.query;
  if (!ticker) return res.status(400).json({ error: 'ticker required' });

  const config = RANGE_CONFIG[range] || RANGE_CONFIG['1mo'];
  const period1 = new Date(Date.now() - config.days * 24 * 60 * 60 * 1000);

  try {
    const result = await yahooFinance.chart(ticker.toUpperCase(), {
      period1: period1.toISOString().split('T')[0],
      interval: config.interval,
    });

    const candles = (result.quotes || [])
      .filter(q => q.open != null && q.close != null)
      .map(q => ({
        time: Math.floor(new Date(q.date).getTime() / 1000),
        open: q.open,
        high: q.high,
        low: q.low,
        close: q.close,
        volume: q.volume || 0,
      }))
      .sort((a, b) => a.time - b.time);

    res.json({ candles });
  } catch (err) {
    console.error('history error:', err.message);
    res.status(502).json({ error: `Could not fetch history for ${ticker}` });
  }
}
