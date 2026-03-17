import yahooFinance from 'yahoo-finance2';

function toDateStr(d) {
  if (!d) return null;
  if (typeof d === 'string') return d;
  const date = d instanceof Date ? d : new Date(d * 1000);
  return date.toISOString().split('T')[0];
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');

  const { ticker } = req.query;
  if (!ticker) return res.status(400).json({ error: 'ticker required' });

  try {
    const summary = await yahooFinance.quoteSummary(ticker.toUpperCase(), {
      modules: ['earnings', 'calendarEvents'],
    });

    const cal = summary.calendarEvents;
    const nextEarnings = cal?.earnings?.earningsDate?.[0];

    const quarterly = summary.earnings?.earningsChart?.quarterly || [];
    const historicalEPS = quarterly.map(q => {
      const actual = typeof q.actual === 'object' ? q.actual?.raw : q.actual;
      const estimate = typeof q.estimate === 'object' ? q.estimate?.raw : q.estimate;
      const surprise =
        actual != null && estimate != null && estimate !== 0
          ? (((actual - estimate) / Math.abs(estimate)) * 100).toFixed(1) + '%'
          : null;
      return { date: q.date, actual, estimate, surprise };
    });

    res.json({
      nextEarningsDate: nextEarnings ? toDateStr(nextEarnings) : null,
      historicalEPS,
    });
  } catch (err) {
    console.error('earnings error:', err.message);
    res.status(502).json({ error: `Could not fetch earnings for ${ticker}` });
  }
}
