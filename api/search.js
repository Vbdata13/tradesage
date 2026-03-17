import yahooFinance from 'yahoo-finance2';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');

  const { q } = req.query;
  if (!q || q.trim().length < 1) return res.json({ results: [] });

  try {
    const result = await yahooFinance.search(q.trim());
    const results = (result.quotes || [])
      .filter(r => r.quoteType === 'EQUITY' || r.quoteType === 'ETF')
      .slice(0, 6)
      .map(r => ({
        ticker: r.symbol,
        shortName: r.shortname || r.longname || r.symbol,
        exchange: r.exchange || '',
        quoteType: r.quoteType,
      }));

    res.json({ results });
  } catch (err) {
    console.error('search error:', err.message);
    res.json({ results: [] });
  }
}
