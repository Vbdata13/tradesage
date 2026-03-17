// Options chain panel

// Black-Scholes delta approximation
function bsDelta(S, K, T, sigma, isCall) {
  if (T <= 0 || sigma <= 0 || S <= 0 || K <= 0) return null;
  const r = 0.05; // risk-free rate approximation
  const d1 = (Math.log(S / K) + (r + (sigma * sigma) / 2) * T) / (sigma * Math.sqrt(T));
  const n = normalCDF(d1);
  return isCall ? n : n - 1;
}

function normalCDF(x) {
  const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741;
  const a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;
  const sign = x < 0 ? -1 : 1;
  const t = 1 / (1 + p * Math.abs(x));
  const y = ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t;
  return 0.5 * (1 + sign * (1 - y * Math.exp(-x * x / 2)));
}

function daysToExpiry(expiryStr) {
  if (!expiryStr) return 30;
  const now = new Date();
  const exp = new Date(expiryStr + 'T16:00:00');
  return Math.max(1, Math.ceil((exp - now) / (1000 * 60 * 60 * 24)));
}

export class OptionsPanel {
  constructor() {
    this.data = null;
    this.currentTicker = null;
    this.onExpiryChange = null;
  }

  render(data, stockPrice) {
    this.data = data;
    this._updateExpiryDropdown(data.expiryDates, data.selectedExpiry);
    this._renderChain(data, stockPrice);
  }

  _updateExpiryDropdown(dates, selected) {
    const sel = document.getElementById('expiry-select');
    if (!sel) return;
    sel.innerHTML = '';
    for (const d of dates) {
      const opt = document.createElement('option');
      opt.value = d;
      opt.textContent = this._fmtExpiry(d);
      if (d === selected) opt.selected = true;
      sel.appendChild(opt);
    }
  }

  _fmtExpiry(str) {
    if (!str) return str;
    const d = new Date(str + 'T12:00:00');
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }

  _renderChain(data, stockPrice) {
    const container = document.getElementById('options-chain-table');
    if (!container) return;

    const { calls = [], puts = [], selectedExpiry } = data;
    if (!calls.length && !puts.length) {
      container.innerHTML = '<p class="no-data">No options data available</p>';
      return;
    }

    const T = daysToExpiry(selectedExpiry) / 365;
    const price = stockPrice || data.underlyingPrice || 0;

    // Get all unique strikes and filter to ±10 from ATM
    const allStrikes = [...new Set([...calls.map(c => c.strike), ...puts.map(p => p.strike)])].sort((a, b) => a - b);
    const atmIdx = allStrikes.reduce((best, s, i) => Math.abs(s - price) < Math.abs(allStrikes[best] - price) ? i : best, 0);
    const visibleStrikes = allStrikes.slice(Math.max(0, atmIdx - 6), atmIdx + 7);

    const callMap = Object.fromEntries(calls.map(c => [c.strike, c]));
    const putMap = Object.fromEntries(puts.map(p => [p.strike, p]));

    const rows = visibleStrikes.map(strike => {
      const call = callMap[strike];
      const put = putMap[strike];
      const isATM = Math.abs(strike - price) === Math.min(...visibleStrikes.map(s => Math.abs(s - price)));

      const callDelta = call ? bsDelta(price, strike, T, (call.iv || 30) / 100, true) : null;
      const putDelta = put ? bsDelta(price, strike, T, (put.iv || 30) / 100, false) : null;

      const fmtDelta = (d) => d != null ? (d > 0 ? '+' : '') + d.toFixed(2) : '—';
      const fmtMid = (c) => c ? '$' + ((c.bid + c.ask) / 2).toFixed(2) : '—';
      const fmtIV = (c) => c?.iv ? c.iv + '%' : '—';
      const fmtOI = (c) => c?.oi ? (c.oi >= 1000 ? (c.oi / 1000).toFixed(1) + 'k' : c.oi) : '—';

      const atmClass = isATM ? ' atm-row' : '';
      const callITM = call?.itm ? ' itm' : '';
      const putITM = put?.itm ? ' itm' : '';

      return `<tr class="${atmClass}">
        <td class="call-iv${callITM}">${fmtIV(call)}</td>
        <td class="call-delta${callITM}">${fmtDelta(callDelta)}</td>
        <td class="call-mid${callITM}">${fmtMid(call)}</td>
        <td class="call-oi${callITM}">${fmtOI(call)}</td>
        <td class="strike-col">${strike}</td>
        <td class="put-oi${putITM}">${fmtOI(put)}</td>
        <td class="put-mid${putITM}">${fmtMid(put)}</td>
        <td class="put-delta${putITM}">${fmtDelta(putDelta)}</td>
        <td class="put-iv${putITM}">${fmtIV(put)}</td>
      </tr>`;
    }).join('');

    container.innerHTML = `
      <table class="options-table">
        <thead>
          <tr>
            <th colspan="4" class="calls-header">CALLS</th>
            <th class="strike-header">STRIKE</th>
            <th colspan="4" class="puts-header">PUTS</th>
          </tr>
          <tr class="sub-header">
            <th>IV</th><th>Δ</th><th>Mid</th><th>OI</th>
            <th></th>
            <th>OI</th><th>Mid</th><th>Δ</th><th>IV</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>`;
  }
}
