import yahooFinance from 'yahoo-finance2';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');

  const { ticker } = req.query;
  if (!ticker) return res.status(400).json({ error: 'ticker required' });

  try {
    const [quote, summary] = await Promise.all([
      yahooFinance.quote(ticker.toUpperCase()),
      yahooFinance.quoteSummary(ticker.toUpperCase(), {
        modules: ['summaryDetail', 'defaultKeyStatistics', 'financialData', 'price'],
      }).catch(() => ({})),
    ]);

    const sd = summary.summaryDetail || {};
    const ks = summary.defaultKeyStatistics || {};

    res.json({
      ticker: quote.symbol,
      shortName: quote.shortName || quote.symbol,
      longName: quote.longName || quote.shortName || quote.symbol,
      exchange: quote.fullExchangeName || quote.exchange || '',
      price: quote.regularMarketPrice,
      change: quote.regularMarketChange,
      changePct: quote.regularMarketChangePercent,
      open: quote.regularMarketOpen,
      dayHigh: quote.regularMarketDayHigh,
      dayLow: quote.regularMarketDayLow,
      volume: quote.regularMarketVolume,
      avgVolume: quote.averageDailyVolume3Month,
      marketCap: sd.marketCap ?? quote.marketCap,
      pe: sd.trailingPE ?? null,
      forwardPE: ks.forwardPE ?? null,
      eps: ks.trailingEps ?? null,
      beta: sd.beta ?? null,
      dividendYield: sd.dividendYield ?? null,
      week52High: sd.fiftyTwoWeekHigh ?? quote.fiftyTwoWeekHigh,
      week52Low: sd.fiftyTwoWeekLow ?? quote.fiftyTwoWeekLow,
      quoteType: quote.quoteType,
    });
  } catch (err) {
    console.error('quote error:', err.message);
    res.status(502).json({ error: `Could not fetch data for ${ticker}` });
  }
}
