import React, { useEffect, useRef, useState } from 'react';
import { Bot, Send, X } from 'lucide-react';
import { api } from '../services/api';
import { normalizeAssistantResponse } from '../services/assistant';

const SUGGESTED_QUESTIONS = [
  'Which sector requires engineering review?',
  'Which sector has the highest predicted risk?',
  'What evidence supports this prediction?',
  'What happens if rainfall increases?',
  'Explain the model limitations.',
  'Open the simulation lab.',
];

export default function FloatingAssistant({ sectorId = 'S4', onNavigate }) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState([
    {
      role: 'assistant',
      text: 'TALUS is a rule-based, evidence-grounded assistant. Select a sector and ask about its current assessment.',
    },
  ]);
  const logRef = useRef(null);

  useEffect(() => {
    if (open && logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [history, open]);

  const ask = async (prompt = question) => {
    const text = prompt.trim();
    if (!text) {
      setError('Enter a question first.');
      return;
    }

    setError('');
    setBusy(true);
    setHistory((current) => [...current, { role: 'user', text }]);
    setQuestion('');

    try {
      const response = normalizeAssistantResponse(await api.queryAssistant(text, sectorId));
      setHistory((current) => [...current, { role: 'assistant', text: response.text }]);
      const target = response.action?.target;
      if (target && onNavigate) {
        onNavigate(target);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'The assistant is unavailable.';
      setError(message);
      setHistory((current) => [
        ...current,
        { role: 'assistant', text: `Unable to retrieve an answer: ${message}` },
      ]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="floating-assistant" aria-live="polite">
      {open && (
        <section className="assistant-panel" aria-label="TALUS AI assistant">
          <header>
            <div>
              <strong>TALUS AI Assistant</strong>
              <small>Rule-based · Sector {sectorId}</small>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close assistant">
              <X size={18} />
            </button>
          </header>

          <div className="assistant-history" ref={logRef}>
            {history.map((message, index) => (
              <div key={`${message.role}-${index}`} className={`assistant-message ${message.role}`}>
                {message.text}
              </div>
            ))}
            {busy && <div className="assistant-message assistant">Retrieving application evidence…</div>}
          </div>

          {!history.some((message) => message.role === 'user') && (
            <div className="assistant-suggestions">
              {SUGGESTED_QUESTIONS.slice(0, 4).map((item) => (
                <button type="button" key={item} onClick={() => ask(item)} disabled={busy}>
                  {item}
                </button>
              ))}
            </div>
          )}

          {error && <div className="assistant-error" role="alert">{error}</div>}

          <form
            className="assistant-input"
            onSubmit={(event) => {
              event.preventDefault();
              ask();
            }}
          >
            <input
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder={`Ask about Sector ${sectorId}…`}
              aria-label="Ask TALUS AI"
            />
            <button type="submit" disabled={busy} aria-label="Send question">
              <Send size={17} />
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        className="assistant-toggle"
        onClick={() => setOpen((current) => !current)}
        aria-label={open ? 'Close TALUS AI assistant' : 'Open TALUS AI assistant'}
        aria-expanded={open}
      >
        <Bot size={21} />
        {!open && <span>Ask TALUS</span>}
      </button>
    </div>
  );
}
