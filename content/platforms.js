/*
 * platforms.js - platform adapter registry
 *
 * Each adapter knows how to find the chat "turns" (message containers) on a
 * given AI platform and how to classify them (user / assistant).
 *
 * NOTE ON SELECTORS: AI chat UIs change often. Selectors below are best-effort
 * and community-maintainable. If one breaks, update only this file.
 *
 * Adapter contract:
 *   id          - stable machine id
 *   name        - display name
 *   hosts       - array of hostnames this adapter matches
 *   turnSelector- CSS selector matching every message turn container
 *   roleOf(el)  - returns 'user' | 'assistant' | 'system' | 'unknown'
 *   title()     - returns a suggested filename/title for the current page
 */
const AIScrollPlatforms = (() => {
  const host = () => (location.host || '').replace(/:\d+$/, '');

  const adapters = [
    {
      id: 'chatgpt',
      name: 'ChatGPT',
      hosts: ['chatgpt.com', 'chat.openai.com'],
      turnSelector: '[data-message-author-role]',
      roleOf(el) {
        const r = el.getAttribute('data-message-author-role');
        return r === 'user' ? 'user' : r === 'assistant' ? 'assistant' : 'unknown';
      },
      title() {
        return document.title.replace(/ - ChatGPT$/, '').trim() || 'ChatGPT conversation';
      }
    },
    {
      id: 'claude',
      name: 'Claude',
      hosts: ['claude.ai'],
      turnSelector: '[data-testid="user-message"], [data-testid="assistant-message"]',
      roleOf(el) {
        return el.getAttribute('data-testid') === 'user-message' ? 'user' : 'assistant';
      },
      title() {
        return document.title.replace(/ - Claude$/, '').trim() || 'Claude conversation';
      }
    },
    {
      id: 'gemini',
      name: 'Gemini',
      hosts: ['gemini.google.com', 'aistudio.google.com'],
      turnSelector: 'user-query, model-response',
      roleOf(el) {
        return el.tagName.toLowerCase() === 'user-query' ? 'user' : 'assistant';
      },
      title() {
        return document.title.replace(/ - Google Gemini$/, '').replace(/ - Gemini$/, '').trim() || 'Gemini conversation';
      }
    },
    {
      id: 'grok',
      name: 'Grok',
      hosts: ['grok.com'],
      turnSelector: '[data-message-id], [data-testid*="message"]',
      roleOf(el) {
        const id = (el.getAttribute('data-testid') || '').toLowerCase();
        if (id.includes('user')) return 'user';
        if (id.includes('assistant')) return 'assistant';
        return 'unknown';
      },
      title() {
        return document.title.replace(/ - Grok$/, '').trim() || 'Grok conversation';
      }
    },
    {
      id: 'deepseek',
      name: 'DeepSeek',
      hosts: ['chat.deepseek.com'],
      turnSelector: '[class*="message"], [class*="Message"]',
      roleOf(el) {
        const cls = (el.className || '').toLowerCase();
        if (cls.includes('user') || cls.includes('_2c0b')) return 'user';
        if (cls.includes('assistant') || cls.includes('_85e0') || cls.includes('markdown')) return 'assistant';
        return 'unknown';
      },
      title() {
        return document.title.trim() || 'DeepSeek conversation';
      }
    },
    {
      id: 'perplexity',
      name: 'Perplexity',
      hosts: ['www.perplexity.ai', 'perplexity.ai'],
      turnSelector: '[data-testid*="message"], [class*="message"]',
      roleOf(el) {
        const t = (el.getAttribute('data-testid') || '') + ' ' + (el.className || '');
        const l = t.toLowerCase();
        if (l.includes('user')) return 'user';
        if (l.includes('assistant') || l.includes('prose')) return 'assistant';
        return 'unknown';
      },
      title() {
        return document.title.replace(/ - Perplexity$/, '').trim() || 'Perplexity thread';
      }
    },
    {
      id: 'poe',
      name: 'Poe',
      hosts: ['poe.com'],
      turnSelector: '[class*="ChatMessage"], [class*="Message"]',
      roleOf(el) {
        const cls = (el.className || '').toLowerCase();
        if (cls.includes('usermessage') || cls.includes('message--user')) return 'user';
        if (cls.includes('botmessage') || cls.includes('message--bot')) return 'assistant';
        return 'unknown';
      },
      title() {
        return document.title.trim() || 'Poe conversation';
      }
    },
    {
      id: 'copilot',
      name: 'Microsoft Copilot',
      hosts: ['copilot.microsoft.com'],
      turnSelector: '[data-content="ai-message"], [data-content="user-message"]',
      roleOf(el) {
        return el.getAttribute('data-content') === 'user-message' ? 'user' : 'assistant';
      },
      title() {
        return document.title.replace(/ - Microsoft Copilot$/, '').trim() || 'Copilot conversation';
      }
    },
    {
      id: 'mistral',
      name: 'Mistral Le Chat',
      hosts: ['chat.mistral.ai'],
      turnSelector: '[class*="message"], [data-testid*="message"]',
      roleOf(el) {
        const l = ((el.className || '') + ' ' + (el.getAttribute('data-testid') || '')).toLowerCase();
        if (l.includes('user')) return 'user';
        if (l.includes('assistant') || l.includes('bot')) return 'assistant';
        return 'unknown';
      },
      title() {
        return document.title.trim() || 'Mistral conversation';
      }
    },
    {
      id: 'kimi',
      name: 'Kimi',
      hosts: ['kimi.moonshot.cn', 'www.kimi.com'],
      turnSelector: '[class*="chat-msg"], [class*="message"]',
      roleOf(el) {
        const l = (el.className || '').toLowerCase();
        if (l.includes('user') || l.includes('me')) return 'user';
        if (l.includes('assistant') || l.includes('ai')) return 'assistant';
        return 'unknown';
      },
      title() {
        return document.title.trim() || 'Kimi conversation';
      }
    }
  ];

  function detect() {
    const h = host();
    return adapters.find((a) => a.hosts.some((hh) => h.endsWith(hh) || h === hh)) || null;
  }

  return {
    adapters,
    detect,
    host
  };
})();
