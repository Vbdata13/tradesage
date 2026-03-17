// API client — all fetch wrappers

const BASE = '';

async function get(path) {
  const res = await fetch(BASE + path);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || res.statusText);
  }
  return res.json();
}

export const API = {
  quote: (ticker) =>
    get(`/api/quote?ticker=${encodeURIComponent(ticker)}`),

  history: (ticker, range = '1mo') =>
    get(`/api/history?ticker=${encodeURIComponent(ticker)}&range=${range}`),

  options: (ticker, expiry = '') =>
    get(`/api/options?ticker=${encodeURIComponent(ticker)}${expiry ? '&expiry=' + expiry : ''}`),

  earnings: (ticker) =>
    get(`/api/earnings?ticker=${encodeURIComponent(ticker)}`),

  search: (q) =>
    get(`/api/search?q=${encodeURIComponent(q)}`),

  async chat(messages, stockContext, onChunk) {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages, stockContext }),
    });

    if (!res.ok) throw new Error('Chat request failed');

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop(); // keep incomplete line

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const raw = line.slice(6).trim();
        if (raw === '[DONE]') return;
        try {
          const parsed = JSON.parse(raw);
          if (parsed.text) onChunk(parsed.text);
          if (parsed.error) throw new Error(parsed.error);
        } catch (e) {
          if (e.message && !e.message.startsWith('Unexpected')) throw e;
        }
      }
    }
  },
};
