import yahooFinance from 'yahoo-finance2';

function toDateStr(d) {
  if (!d) return null;
  if (typeof d === 'string') return d;
  const date = d instanceof Date ? d : new Date(d * 1000);
  return date.toISOString().split('T')[0];
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');

  const { ticker, expiry } = req.query;
  if (!ticker) return res.status(400).json({ error: 'ticker required' });

  try {
    const opts = expiry ? { date: new Date(expiry) } : {};
    const result = await yahooFinance.options(ticker.toUpperCase(), opts);

    const expiryDates = (result.expirationDates || []).map(toDateStr).filter(Boolean);
    const chain = result.options?.[0] || {};

    const fmt = (c) => ({
      strike: c.strike,
      bid: c.bid ?? 0,
      ask: c.ask ?? 0,
      lastPrice: c.lastPrice ?? 0,
      iv: c.impliedVolatility ? Math.round(c.impliedVolatility * 100) : null,
      oi: c.openInterest ?? 0,
      volume: c.volume ?? 0,
      itm: c.inTheMoney ?? false,
    });

    res.json({
      expiryDates,
      selectedExpiry: expiry || expiryDates[0] || null,
      underlyingPrice: result.quote?.regularMarketPrice ?? null,
      calls: (chain.calls || []).map(fmt),
      puts: (chain.puts || []).map(fmt),
    });
  } catch (err) {
    console.error('options error:', err.message);
    res.status(502).json({ error: `Could not fetch options for ${ticker}` });
  }
}
