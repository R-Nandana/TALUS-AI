export function normalizeAssistantResponse(value) {
  if (typeof value === 'string') {
    return {
      text: value.trim() || 'The assistant did not return a response.',
      intent: 'fallback',
      action: null,
    };
  }

  if (!value || typeof value !== 'object') {
    return {
      text: 'The assistant did not return a usable response.',
      intent: 'fallback',
      action: null,
    };
  }

  const candidate = value.text ?? value.answer ?? value.response ?? value.speak;
  const text = typeof candidate === 'string' && candidate.trim()
    ? candidate.trim()
    : 'The assistant did not return a usable human-readable response.';

  return {
    text,
    intent: typeof value.intent === 'string' ? value.intent : 'fallback',
    action: value.action && typeof value.action === 'object' ? value.action : null,
  };
}
