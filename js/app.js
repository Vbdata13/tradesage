import { API } from './data.js';
import { Charts, computeLatestRSI, computeLatestEMA } from './charts.js';
import { OptionsPanel } from './options.js';
import { Chat } from './chat.js';

const DEFAULT_WATCHLIST = ['AAPL', 'NVDA', 'SPY', 'TSLA'];
const WATCHLIST_KEY = 'tradesage_watchlist';

class App {
  constructor() {
    this.ticker = 'AAPL';
    this.range = '1mo';
    this.watchlist = this._loadWatchlist();
    this.quoteData = null;
    this.historyData = null;
    this.optionsData = null;
    this.earningsData = null;

    this.charts = new Charts();
    this.optionsPanel = new OptionsPanel();
    this.chat = new Chat();

    this._searchDebounce = null;
    this._loading = false;
  }

  async init() {
    this.charts.init();
    this.chat.init();
    this._bindEvents();
    await this._renderWatchlistPrices();
    await this.loadStock(this.ticker);
  }

  // ── Stock Loading ───────────────────────────────────────────────────────

  async loadStock(ticker) {
    ticker = ticker.toUpperCase().trim();
    if (!ticker) return;
    if (this._loading) return;

    this._loading = true;
    this.ticker = ticker;
    this._setLoadingState(true);
    this._highlightWatchlistItem(ticker);
    this.chat.onStockChange(ticker);

    try {
      // Load quote + history + earnings in parallel
      const [quote, history, earnings] = await Promise.all([
        API.quote(ticker),
        API.history(ticker, this.range),
        API.earnings(ticker).catch(() => ({ nextEarningsDate: null, historicalEPS: [] })),
      ]);

      this.quoteData = quote;
      this.historyData = history;
      this.earningsData = earnings;

      this._renderStockHero(quote);
      this._renderMetrics(quote, earnings);
      this.charts.update(history.candles);

      // Load options (non-blocking)
      API.options(ticker).then(opts => {
        this.optionsData = opts;
        this.optionsPanel.render(opts, quote.price);
        this.chat.setContext(this._buildChatContext());
      }).catch(() => {
        document.getElementById('options-chain-table').innerHTML =
          '<p class="no-data">Options data unavailable for this symbol</p>';
      });

      this.chat.setContext(this._buildChatContext());
      this._updatePageTitle(quote);

      // Update watchlist entry if present
      this._updateWatchlistItem(quote);

    } catch (err) {
      this._showError(`Could not load ${ticker}: ${err.message}`);
    } finally {
      this._loading = false;
      this._setLoadingState(false);
    }
  }

  // ── Context for Claude ──────────────────────────────────────────────────

  _buildChatContext() {
    const q = this.quoteData;
    const candles = this.historyData?.candles || [];

    const rsi14 = computeLatestRSI(candles, 14);
    const ema20 = computeLatestEMA(candles, 20);
    const ema50 = computeLatestEMA(candles, 50);
    const ema200 = computeLatestEMA(candles, 200);

    // ATM IV from options
    let iv30d = null;
    let ivEnvironment = 'Normal';
    if (this.optionsData) {
      const price = q?.price;
      const chain = [...(this.optionsData.calls || []), ...(this.optionsData.puts || [])];
      const atm = chain
        .filter(c => c.iv != null && c.strike != null)
        .sort((a, b) => Math.abs(a.strike - price) - Math.abs(b.strike - price))
        .slice(0, 4);
      if (atm.length) {
        iv30d = atm.reduce((s, c) => s + c.iv, 0) / atm.length;
        if (iv30d < 20) ivEnvironment = 'Low';
        else if (iv30d < 35) ivEnvironment = 'Normal';
        else if (iv30d < 50) ivEnvironment = 'Elevated';
        else ivEnvironment = 'High';
      }
    }

    const w52lo = q?.week52Low;
    const w52hi = q?.week52High;
    const week52Pct = (w52lo != null && w52hi != null && w52hi !== w52lo)
      ? ((q.price - w52lo) / (w52hi - w52lo)) * 100
      : null;

    return {
      ticker: q?.ticker,
      price: q?.price,
      changePct: q?.changePct,
      rsi14,
      ema20,
      ema50,
      ema200,
      iv30d,
      ivEnvironment,
      nextEarningsDate: this.earningsData?.nextEarningsDate,
      pe: q?.pe,
      fwdPe: q?.forwardPE,
      week52High: q?.week52High,
      week52Low: q?.week52Low,
      week52Pct,
      marketCap: q?.marketCap,
    };
  }

  // ── Rendering ───────────────────────────────────────────────────────────

  _renderStockHero(q) {
    document.getElementById('stock-short-name').textContent = q.shortName || q.ticker;
    document.getElementById('stock-exchange').textContent = q.exchange || '';
    document.getElementById('stock-ticker').textContent = q.ticker;
    document.getElementById('stock-price').textContent = '$' + q.price?.toFixed(2);

    const changeEl = document.getElementById('stock-change');
    const positive = q.change >= 0;
    changeEl.textContent = `${positive ? '+' : ''}${q.change?.toFixed(2)} (${positive ? '+' : ''}${q.changePct?.toFixed(2)}%)`;
    changeEl.className = 'stock-change ' + (positive ? 'positive' : 'negative');
  }

  _renderMetrics(q, earnings) {
    const grid = document.getElementById('metrics-grid');
    const fmt = (v, pre = '', suf = '', dec = 2) =>
      v != null ? pre + Number(v).toFixed(dec) + suf : '—';
    const fmtMktCap = (v) => {
      if (v == null) return '—';
      if (v >= 1e12) return '$' + (v / 1e12).toFixed(2) + 'T';
      if (v >= 1e9) return '$' + (v / 1e9).toFixed(1) + 'B';
      return '$' + (v / 1e6).toFixed(0) + 'M';
    };
    const fmtVol = (v) => {
      if (v == null) return '—';
      if (v >= 1e6) return (v / 1e6).toFixed(1) + 'M';
      if (v >= 1e3) return (v / 1e3).toFixed(0) + 'K';
      return v;
    };

    const nextEarnings = earnings?.nextEarningsDate
      ? new Date(earnings.nextEarningsDate + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
      : '—';

    grid.innerHTML = `
      <div class="metric-item"><span class="metric-label">Mkt Cap</span><span class="metric-value">${fmtMktCap(q.marketCap)}</span></div>
      <div class="metric-item"><span class="metric-label">P/E</span><span class="metric-value">${fmt(q.pe, '', '', 1)}</span></div>
      <div class="metric-item"><span class="metric-label">Fwd P/E</span><span class="metric-value">${fmt(q.forwardPE, '', '', 1)}</span></div>
      <div class="metric-item"><span class="metric-label">EPS</span><span class="metric-value">${fmt(q.eps, '$')}</span></div>
      <div class="metric-item"><span class="metric-label">Beta</span><span class="metric-value">${fmt(q.beta)}</span></div>
      <div class="metric-item"><span class="metric-label">Div Yield</span><span class="metric-value">${q.dividendYield != null ? (q.dividendYield * 100).toFixed(2) + '%' : '—'}</span></div>
      <div class="metric-item"><span class="metric-label">52W Low</span><span class="metric-value">${fmt(q.week52Low, '$')}</span></div>
      <div class="metric-item"><span class="metric-label">52W High</span><span class="metric-value">${fmt(q.week52High, '$')}</span></div>
      <div class="metric-item"><span class="metric-label">Avg Vol</span><span class="metric-value">${fmtVol(q.avgVolume)}</span></div>
      <div class="metric-item earnings-item"><span class="metric-label">Next Earnings</span><span class="metric-value accent">${nextEarnings}</span></div>`;
  }

  _updatePageTitle(q) {
    document.title = `${q.ticker} $${q.price?.toFixed(2)} — TradeSage`;
  }

  _updateWatchlistItem(quote) {
    const item = document.querySelector(`[data-ticker="${quote.ticker}"]`);
    if (!item) return;
    const priceEl = item.querySelector('.wl-price');
    const changeEl = item.querySelector('.wl-change');
    if (priceEl) priceEl.textContent = '$' + quote.price?.toFixed(2);
    if (changeEl) {
      const pos = quote.changePct >= 0;
      changeEl.textContent = (pos ? '+' : '') + quote.changePct?.toFixed(2) + '%';
      changeEl.className = 'wl-change ' + (pos ? 'positive' : 'negative');
    }
  }

  // ── Watchlist ───────────────────────────────────────────────────────────

  _loadWatchlist() {
    try {
      return JSON.parse(localStorage.getItem(WATCHLIST_KEY)) || DEFAULT_WATCHLIST;
    } catch {
      return [...DEFAULT_WATCHLIST];
    }
  }

  _saveWatchlist() {
    localStorage.setItem(WATCHLIST_KEY, JSON.stringify(this.watchlist));
  }

  async _renderWatchlistPrices() {
    const container = document.getElementById('watchlist-items');
    // Render placeholders first
    container.innerHTML = this.watchlist.map(t => this._watchlistItemHTML(t)).join('');

    // Fetch all prices in parallel
    await Promise.allSettled(
      this.watchlist.map(ticker =>
        API.quote(ticker).then(q => this._updateWatchlistItem(q)).catch(() => {})
      )
    );
  }

  _watchlistItemHTML(ticker) {
    return `<div class="wl-item" data-ticker="${ticker}">
      <div class="wl-left">
        <span class="wl-ticker">${ticker}</span>
        <span class="wl-price">—</span>
      </div>
      <div class="wl-right">
        <span class="wl-change">—</span>
        <button class="wl-remove" data-remove="${ticker}" title="Remove">×</button>
      </div>
    </div>`;
  }

  _highlightWatchlistItem(ticker) {
    document.querySelectorAll('.wl-item').forEach(el => {
      el.classList.toggle('active', el.dataset.ticker === ticker);
    });
  }

  addToWatchlist(ticker) {
    ticker = ticker.toUpperCase();
    if (this.watchlist.includes(ticker)) return;
    this.watchlist.push(ticker);
    this._saveWatchlist();
    const container = document.getElementById('watchlist-items');
    container.insertAdjacentHTML('beforeend', this._watchlistItemHTML(ticker));
    API.quote(ticker).then(q => this._updateWatchlistItem(q)).catch(() => {});
  }

  removeFromWatchlist(ticker) {
    this.watchlist = this.watchlist.filter(t => t !== ticker);
    this._saveWatchlist();
    document.querySelector(`[data-ticker="${ticker}"]`)?.remove();
  }

  // ── Event Binding ───────────────────────────────────────────────────────

  _bindEvents() {
    // Watchlist clicks
    document.getElementById('watchlist-items').addEventListener('click', (e) => {
      const removeBtn = e.target.closest('.wl-remove');
      if (removeBtn) {
        this.removeFromWatchlist(removeBtn.dataset.remove);
        return;
      }
      const item = e.target.closest('.wl-item');
      if (item) this.loadStock(item.dataset.ticker);
    });

    // Add stock button
    document.getElementById('add-stock-btn').addEventListener('click', () => {
      const search = document.getElementById('stock-search');
      search.focus();
    });

    // Search
    const searchInput = document.getElementById('stock-search');
    const dropdown = document.getElementById('search-dropdown');

    searchInput.addEventListener('input', () => {
      clearTimeout(this._searchDebounce);
      const q = searchInput.value.trim();
      if (!q) { this._hideSearchDropdown(); return; }
      this._searchDebounce = setTimeout(() => this._runSearch(q), 280);
    });

    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const val = searchInput.value.trim().toUpperCase();
        if (val) {
          this._hideSearchDropdown();
          searchInput.value = '';
          this.loadStock(val);
          this.addToWatchlist(val);
        }
      }
      if (e.key === 'Escape') this._hideSearchDropdown();
    });

    document.addEventListener('click', (e) => {
      if (!searchInput.contains(e.target) && !dropdown.contains(e.target)) {
        this._hideSearchDropdown();
      }
    });

    // Timeframe buttons
    document.querySelectorAll('.tf-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        document.querySelectorAll('.tf-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.range = btn.dataset.range;
        const history = await API.history(this.ticker, this.range).catch(() => null);
        if (history) {
          this.historyData = history;
          this.charts.update(history.candles);
          this.chat.setContext(this._buildChatContext());
        }
      });
    });

    // Options expiry change
    document.getElementById('expiry-select').addEventListener('change', async (e) => {
      const expiry = e.target.value;
      const opts = await API.options(this.ticker, expiry).catch(() => null);
      if (opts) {
        this.optionsData = opts;
        this.optionsPanel.render(opts, this.quoteData?.price);
        this.chat.setContext(this._buildChatContext());
      }
    });

    // Mobile tabs
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const tab = btn.dataset.tab;
        const chatPanel = document.getElementById('chat-panel');
        const optionsSection = document.getElementById('options-section');
        const mainPanel = document.getElementById('main-panel');

        if (tab === 'chat') {
          chatPanel.classList.add('mobile-visible');
          mainPanel.style.overflow = 'hidden';
        } else {
          chatPanel.classList.remove('mobile-visible');
          mainPanel.style.overflow = '';
          if (tab === 'options') {
            setTimeout(() => optionsSection.scrollIntoView({ behavior: 'smooth' }), 50);
          } else {
            mainPanel.scrollTop = 0;
          }
        }
      });
    });
  }

  async _runSearch(q) {
    const dropdown = document.getElementById('search-dropdown');
    try {
      const { results } = await API.search(q);
      if (!results.length) { this._hideSearchDropdown(); return; }
      dropdown.innerHTML = results.map(r => `
        <div class="search-result" data-ticker="${r.ticker}">
          <span class="sr-ticker">${r.ticker}</span>
          <span class="sr-name">${r.shortName}</span>
          <span class="sr-type">${r.quoteType}</span>
        </div>`).join('');
      dropdown.classList.remove('hidden');

      dropdown.querySelectorAll('.search-result').forEach(el => {
        el.addEventListener('click', () => {
          const ticker = el.dataset.ticker;
          document.getElementById('stock-search').value = '';
          this._hideSearchDropdown();
          this.loadStock(ticker);
          this.addToWatchlist(ticker);
        });
      });
    } catch {
      this._hideSearchDropdown();
    }
  }

  _hideSearchDropdown() {
    document.getElementById('search-dropdown').classList.add('hidden');
  }

  _setLoadingState(on) {
    document.getElementById('app-body').classList.toggle('loading', on);
  }

  _showError(msg) {
    document.getElementById('stock-short-name').textContent = msg;
    document.getElementById('stock-price').textContent = '—';
    document.getElementById('stock-change').textContent = '';
  }
}

// Boot
window.addEventListener('DOMContentLoaded', () => {
  const app = new App();
  app.init().catch(console.error);
});
