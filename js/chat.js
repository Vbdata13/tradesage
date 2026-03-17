// Chat interface — streaming messages + history management
import { API } from './data.js';

export class Chat {
  constructor() {
    this.messages = []; // { role: 'user'|'assistant', content: string }
    this.stockContext = null;
    this.isStreaming = false;
    this._currentTicker = null;
  }

  init() {
    const input = document.getElementById('chat-input');
    const sendBtn = document.getElementById('send-btn');

    // Auto-resize textarea
    input.addEventListener('input', () => {
      input.style.height = 'auto';
      input.style.height = Math.min(input.scrollHeight, 120) + 'px';
      sendBtn.disabled = !input.value.trim() || this.isStreaming;
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        this._handleSend();
      }
    });

    sendBtn.addEventListener('click', () => this._handleSend());

    // Quick prompt buttons
    document.getElementById('quick-prompts').addEventListener('click', (e) => {
      const btn = e.target.closest('.quick-btn');
      if (!btn) return;
      const prompt = btn.dataset.prompt.replace('{ticker}', this._currentTicker || 'this stock');
      input.value = prompt;
      input.style.height = 'auto';
      input.style.height = Math.min(input.scrollHeight, 120) + 'px';
      sendBtn.disabled = false;
      this._handleSend();
    });
  }

  setContext(ctx) {
    this.stockContext = ctx;
    this._currentTicker = ctx?.ticker;
  }

  onStockChange(ticker) {
    if (this._currentTicker === ticker) return;
    this._currentTicker = ticker;
    // Add a subtle context divider
    this._addDivider(ticker);
  }

  _addDivider(ticker) {
    const msgs = document.getElementById('chat-messages');
    if (!msgs) return;
    const div = document.createElement('div');
    div.className = 'chat-divider';
    div.textContent = `— ${ticker} —`;
    msgs.appendChild(div);
    this._scrollToBottom();
  }

  async _handleSend() {
    const input = document.getElementById('chat-input');
    const text = input.value.trim();
    if (!text || this.isStreaming) return;

    input.value = '';
    input.style.height = 'auto';
    document.getElementById('send-btn').disabled = true;

    this._addUserMessage(text);
    this.messages.push({ role: 'user', content: text });

    this.isStreaming = true;
    const { el, contentEl } = this._addBotMessage('');

    let fullText = '';
    try {
      await API.chat(this.messages, this.stockContext, (chunk) => {
        fullText += chunk;
        contentEl.innerHTML = window.marked.parse(fullText);
        this._scrollToBottom();
      });
      this.messages.push({ role: 'assistant', content: fullText });
    } catch (err) {
      contentEl.innerHTML = `<span class="chat-error">Error: ${err.message}</span>`;
    } finally {
      this.isStreaming = false;
      el.classList.remove('streaming');
      const inp = document.getElementById('chat-input');
      document.getElementById('send-btn').disabled = !inp.value.trim();
    }
  }

  _addUserMessage(text) {
    const msgs = document.getElementById('chat-messages');
    const div = document.createElement('div');
    div.className = 'chat-message user-message';
    div.innerHTML = `
      <div class="msg-content">
        <p>${this._escapeHtml(text)}</p>
      </div>
      <div class="msg-avatar user-avatar">You</div>`;
    msgs.appendChild(div);
    this._scrollToBottom();
  }

  _addBotMessage(initial) {
    const msgs = document.getElementById('chat-messages');
    const div = document.createElement('div');
    div.className = 'chat-message bot-message streaming';
    const contentEl = document.createElement('div');
    contentEl.className = 'msg-content';
    contentEl.innerHTML = initial ? window.marked.parse(initial) : '<span class="typing-cursor">▋</span>';
    div.innerHTML = `<div class="msg-avatar bot-avatar">◆</div>`;
    div.appendChild(contentEl);
    msgs.appendChild(div);
    this._scrollToBottom();
    return { el: div, contentEl };
  }

  _scrollToBottom() {
    const msgs = document.getElementById('chat-messages');
    if (msgs) msgs.scrollTop = msgs.scrollHeight;
  }

  _escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
