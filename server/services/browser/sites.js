// How to drive each AI chat website through Chrome remote debugging.
// These sites change their HTML from time to time. If one stops working:
// open the site, press F12, inspect the message box / the AI reply, and update
// the selectors below (several fallbacks per field are tried in order).
export const SITES = {
  openai: {
    label: 'ChatGPT',
    newChatUrl: 'https://chatgpt.com/',
    hosts: ['chatgpt.com', 'chat.openai.com'],
    input: ['#prompt-textarea', 'div[contenteditable="true"][role="textbox"]', 'div[contenteditable="true"]', 'textarea'],
    send: ['button[data-testid="send-button"]', '#composer-submit-button', 'button[aria-label*="Send"]'],
    stop: ['button[data-testid="stop-button"]', 'button[aria-label*="Stop"]'],
    // 2026 layout: each answer is a [data-chatgpt-assistant-response] block; older layout used data-message-author-role.
    response: ['[data-chatgpt-assistant-response]', '[data-markdown-text-style="assistant-message"]', '[data-message-author-role="assistant"]'],
  },
  anthropic: {
    label: 'Claude',
    newChatUrl: 'https://claude.ai/new',
    hosts: ['claude.ai'],
    input: ['div[contenteditable="true"].ProseMirror', 'div[contenteditable="true"]', 'textarea'],
    send: ['button[aria-label="Send message"]', 'button[aria-label*="Send"]'],
    stop: ['button[aria-label="Stop response"]', 'button[aria-label*="Stop"]'],
    response: ['[data-testid="assistant-message"]', 'div.font-claude-response', 'div.font-claude-message', '[data-is-streaming]'],
    streaming: '[data-is-streaming="true"]',
  },
  gemini: {
    label: 'Gemini',
    newChatUrl: 'https://gemini.google.com/app',
    hosts: ['gemini.google.com'],
    input: ['rich-textarea .ql-editor', 'div.ql-editor[contenteditable="true"]', 'div[contenteditable="true"]', 'textarea'],
    send: ['button[aria-label*="Send"]', 'button.send-button'],
    stop: ['button[aria-label*="Stop"]', 'button[aria-label*="stop" i]', 'button.stop', 'mat-icon[fonticon="stop"]', '[data-mat-icon-name="stop"]'],
    // 2026 layout: model-response > … > structured-content-container.model-response-text > message-content
    response: ['model-response message-content', 'model-response .markdown', '.model-response-text', '[id^="message-content-id"]', 'model-response'],
  },
  deepseek: {
    label: 'DeepSeek',
    newChatUrl: 'https://chat.deepseek.com/',
    hosts: ['chat.deepseek.com'],
    input: ['textarea#chat-input', 'textarea'],
    send: [], // Enter key sends
    stop: [],
    response: ['.ds-markdown'],
  },
  copilot: {
    label: 'Copilot',
    // copilot.microsoft.com now redirects to copilot.com, whose home page is a landing page
    // without a message box: the chat itself is at /chat.
    newChatUrl: 'https://copilot.com/chat',
    hosts: ['copilot.com', 'copilot.microsoft.com'],
    input: [
      'textarea#userInput',
      'textarea[placeholder*="Copilot" i]',
      'div[contenteditable="true"][role="textbox"]',
      'textarea[placeholder]',
      'div[contenteditable="true"]',
      'textarea',
    ],
    send: ['button[aria-label="Submit message"]', 'button[aria-label*="Submit" i]', 'button[aria-label*="Send" i]'],
    stop: ['button[aria-label*="Stop" i]', 'button[aria-label*="Interrupt" i]', 'button[data-testid*="stop" i]'],
    response: ['[data-content="ai-message"]', 'div[class*="ai-message"]', '[data-testid*="ai-message" i]'],
    // /chat can reopen the last conversation: a new prompt starts with "New chat".
    newChatButton: true,
  },
  perplexity: {
    label: 'Perplexity',
    newChatUrl: 'https://www.perplexity.ai/',
    hosts: ['perplexity.ai', 'www.perplexity.ai'],
    input: ['#ask-input', 'div[contenteditable="true"]', 'textarea'],
    send: ['button[aria-label="Submit"]', 'button[aria-label*="Submit"]'],
    stop: ['button[aria-label*="Stop"]'],
    response: ['div.prose', '[id^="markdown-content"]'],
  },
};

// Every site gets a file input selector for PDF uploads.
for (const s of Object.values(SITES)) s.fileInput = s.fileInput || ['input[type="file"]'];

export function siteForUrl(url) {
  try {
    const host = new URL(url).hostname;
    return Object.entries(SITES).find(([, s]) => s.hosts.some((h) => host === h || host.endsWith('.' + h)))?.[0] || null;
  } catch {
    return null;
  }
}
