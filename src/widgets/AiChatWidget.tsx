import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  RefreshCw,
  Send,
  Settings,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { bridge } from '../services/bridge';
import { useAppActionBus } from '../state/actionBus';
import { useDashboardContextBus } from '../state/contextBus';
import type {
  AiChatMessage,
  AiChatWidgetConfig,
  AiModelOption,
  AiProvider,
} from '../types/dashboard';
import type { WidgetComponentProps, WidgetSettingsProps } from './registry';

const QUICK_PROMPTS = [
  'Give me a briefing from my dashboard & tasks.',
  'Switch to Liquid Glass with an auto-hiding top bar.',
  'Rearrange my widgets into a clean, balanced layout.',
  'Search the web for today’s top tech headlines.',
];

// Safe React-node markdown renderer (no dangerouslySetInnerHTML)
function renderFormattedText(content: string): React.ReactNode {
  const blocks = content.split(/```/);
  return blocks.map((block, idx) => {
    if (idx % 2 === 1) {
      const firstNewline = block.indexOf('\n');
      const codeBody = firstNewline >= 0 ? block.slice(firstNewline + 1) : block;
      return (
        <pre key={idx}>
          <code>{codeBody}</code>
        </pre>
      );
    }

    const lines = block.split('\n');
    return (
      <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {lines.map((line, lineIdx) => {
          if (!line.trim()) return <div key={lineIdx} style={{ height: 4 }} />;
          const isBullet = /^\s*[-*•]\s+/.test(line);
          const text = isBullet ? line.replace(/^\s*[-*•]\s+/, '') : line;
          const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
          const rendered = parts.map((part, pIdx) => {
            if (part.startsWith('**') && part.endsWith('**')) {
              return <strong key={pIdx}>{part.slice(2, -2)}</strong>;
            }
            if (part.startsWith('`') && part.endsWith('`')) {
              return (
                <code
                  key={pIdx}
                  style={{
                    padding: '1px 5px',
                    borderRadius: 5,
                    background: 'rgba(0,0,0,0.28)',
                  }}
                >
                  {part.slice(1, -1)}
                </code>
              );
            }
            return <React.Fragment key={pIdx}>{part}</React.Fragment>;
          });

          if (isBullet) {
            return (
              <div key={lineIdx} style={{ display: 'flex', gap: 6, paddingLeft: 4 }}>
                <span style={{ color: 'var(--accent)' }}>•</span>
                <span>{rendered}</span>
              </div>
            );
          }
          return <div key={lineIdx}>{rendered}</div>;
        })}
      </div>
    );
  });
}

export const AiChatWidget: React.FC<WidgetComponentProps<AiChatWidgetConfig>> = ({
  widget,
  config,
  onUpdateConfig,
  onOpenSettings,
  globalAi,
  userName,
}) => {
  const { snapshots } = useDashboardContextBus();
  const { appState, executeAiActions } = useAppActionBus();

  const maxMessages = Math.max(4, Math.min(100, Math.round(config.maxMessages ?? 16)));
  const [messages, setMessages] = useState<AiChatMessage[]>(() =>
    Array.isArray(config.savedMessages) ? config.savedMessages.slice(-maxMessages) : []
  );
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inspectContext, setInspectContext] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Keep local state trimmed if user lowers maxMessages in settings
  useEffect(() => {
    setMessages((prev) => {
      if (prev.length <= maxMessages) return prev;
      const trimmed = prev.slice(-maxMessages);
      onUpdateConfig({ savedMessages: trimmed });
      return trimmed;
    });
  }, [maxMessages, onUpdateConfig]);

  const allowWebSearch = config.allowWebSearch !== false;
  const allowAppActions = config.allowAppActions !== false;

  const activeProvider: AiProvider = (config.providerOverride || globalAi.provider) as AiProvider;
  const activeModel = (config.modelOverride?.trim() || globalAi.models[activeProvider] || '').trim();

  const availableSnapshots = useMemo(
    () => Object.values(snapshots).filter((s) => s.widgetId !== widget.id),
    [snapshots, widget.id]
  );

  const enabledSnapshots = useMemo(
    () =>
      availableSnapshots.filter(
        (s) => !(config.excludedWidgetIds ?? []).includes(s.widgetId)
      ),
    [availableSnapshots, config.excludedWidgetIds]
  );

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending]);

  const toggleWidgetContext = (targetId: string) => {
    const excluded = new Set(config.excludedWidgetIds ?? []);
    if (excluded.has(targetId)) {
      excluded.delete(targetId);
    } else {
      excluded.add(targetId);
    }
    onUpdateConfig({ excludedWidgetIds: Array.from(excluded) });
  };

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? draft).trim();
    if (!text || sending) return;

    const userMsg: AiChatMessage = {
      id: `m-${Date.now()}-u`,
      role: 'user',
      content: text,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg].slice(-maxMessages);
    setMessages(nextHistory);
    onUpdateConfig({ savedMessages: nextHistory });
    setDraft('');
    setSending(true);
    setError(null);

    try {
      const baseUrl =
        activeProvider === 'openai'
          ? globalAi.openaiBaseUrl
          : activeProvider === 'ollama'
            ? globalAi.ollamaBaseUrl
            : undefined;

      const res = await bridge.sendAiChat({
        provider: activeProvider,
        model: activeModel,
        baseUrl,
        customSystemPrompt: config.customSystemPrompt,
        allowWebSearch,
        allowAppActions,
        messages: nextHistory.map((m) => ({
          role: m.role,
          content: m.content,
        })),
        dashboardContext: enabledSnapshots,
        appState,
      });

      const actionLogs =
        allowAppActions && res.actions && res.actions.length > 0
          ? await executeAiActions(res.actions)
          : [];

      const assistantMsg: AiChatMessage = {
        id: `m-${Date.now()}-a`,
        role: 'assistant',
        content: res.reply,
        timestamp: new Date().toISOString(),
        provider: res.provider,
        model: res.model,
        webSources: res.webSources,
        searchedQueries: res.searchedQueries,
        actionLogs,
      };
      const withReply = [...nextHistory, assistantMsg].slice(-maxMessages);
      setMessages(withReply);
      onUpdateConfig({ savedMessages: withReply });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI request failed');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="ai-chat-wrap">
      {/* Provider status, capability toggles & widget context chips */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flexShrink: 0 }}>
        <div className="field-row" style={{ fontSize: '0.74rem', color: 'var(--text-muted)', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
            <span className="pill" style={{ fontSize: '0.71rem' }}>
              <Bot size={12} style={{ color: 'var(--accent)' }} />
              {activeProvider} · {activeModel || 'no model'}
            </span>

            <button
              type="button"
              className={`context-chip${allowWebSearch ? ' enabled' : ''}`}
              onClick={() => onUpdateConfig({ allowWebSearch: !allowWebSearch })}
              title="Allow Lifeboard AI to search the live web"
            >
              <Globe size={11} />
              <span>Web</span>
            </button>

            <button
              type="button"
              className={`context-chip${allowAppActions ? ' enabled' : ''}`}
              onClick={() => onUpdateConfig({ allowAppActions: !allowAppActions })}
              title="Allow Lifeboard AI to manage tasks, widgets, themes, dock & Obsidian"
            >
              <Wand2 size={11} />
              <span>App Control</span>
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
            {messages.length > 0 ? (
              <span
                style={{ fontSize: '0.68rem', color: 'var(--text-muted)', paddingRight: 2 }}
                title={`Storing up to ${maxMessages} messages for conversation reference`}
              >
                {messages.length}/{maxMessages}
              </span>
            ) : null}
            <button
              type="button"
              className="btn btn-icon btn-ghost"
              style={{ width: 24, height: 24 }}
              title={inspectContext ? 'Hide live AI context preview' : 'Inspect what dashboard data the AI sees'}
              aria-label="Inspect AI dashboard context"
              onClick={() => setInspectContext((v) => !v)}
            >
              {inspectContext ? <EyeOff size={13} /> : <Eye size={13} />}
            </button>
            {messages.length > 0 ? (
              <button
                type="button"
                className="btn btn-icon btn-ghost"
                style={{ width: 24, height: 24 }}
                title="Clear conversation"
                aria-label="Clear conversation"
                onClick={() => {
                  setMessages([]);
                  onUpdateConfig({ savedMessages: [] });
                  setError(null);
                }}
              >
                <Trash2 size={13} />
              </button>
            ) : null}
          </div>
        </div>

        {/* Toggleable dashboard context pills */}
        <div className="ai-context-bar" aria-label="Dashboard widgets shared with AI">
          <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Context:</span>
          {availableSnapshots.length === 0 ? (
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              No active widgets reporting data yet
            </span>
          ) : (
            availableSnapshots.map((snap) => {
              const isEnabled = !(config.excludedWidgetIds ?? []).includes(snap.widgetId);
              return (
                <button
                  key={snap.widgetId}
                  type="button"
                  className={`context-chip${isEnabled ? ' enabled' : ''}`}
                  onClick={() => toggleWidgetContext(snap.widgetId)}
                  title={
                    isEnabled
                      ? `AI can read "${snap.title}". Click to exclude.`
                      : `"${snap.title}" is hidden from AI. Click to include.`
                  }
                >
                  <span>{snap.title}</span>
                </button>
              );
            })
          )}
        </div>

        {inspectContext ? (
          <div
            className="item-card"
            style={{
              maxHeight: 140,
              overflowY: 'auto',
              fontSize: '0.73rem',
              fontFamily: 'ui-monospace, Consolas, monospace',
              whiteSpace: 'pre-wrap',
              color: 'var(--text-secondary)',
            }}
          >
            {enabledSnapshots.length === 0
              ? '(No widget context enabled)'
              : enabledSnapshots
                  .map((s) => `=== ${s.title} (${s.updatedAt}) ===\n${s.summary}`)
                  .join('\n\n')}
          </div>
        ) : null}
      </div>

      {/* Chat message stream */}
      <div ref={scrollRef} className="ai-messages">
        {messages.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '8px 2px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-secondary)', fontSize: '0.84rem' }}>
              <Sparkles size={16} style={{ color: 'var(--accent)', flexShrink: 0 }} />
              <span>
                {userName ? `Hi ${userName}! ` : ''}Ask about your dashboard, search the web, manage
                tasks, or configure any widget, theme, or layout.
              </span>
            </div>

            {config.showQuickPrompts ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="item-card clickable"
                    style={{ textAlign: 'left', fontSize: '0.8rem', padding: '7px 10px', color: 'var(--text-primary)' }}
                    onClick={() => void sendMessage(prompt)}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className={`ai-bubble ${msg.role}`}>
              {msg.role === 'assistant' ? renderFormattedText(msg.content) : msg.content}

              {/* Executed App Actions Badges */}
              {msg.actionLogs && msg.actionLogs.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 8 }}>
                  {msg.actionLogs.map((log, idx) => (
                    <div
                      key={idx}
                      className={`status-inline ${log.ok ? 'ok' : 'error'}`}
                      style={{ fontSize: '0.73rem', padding: '3px 7px' }}
                    >
                      {log.ok ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
                      <span>{log.summary}</span>
                    </div>
                  ))}
                </div>
              ) : null}

              {/* Web Search Sources */}
              {msg.webSources && msg.webSources.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 8, paddingTop: 7, borderTop: '1px solid var(--border-subtle)' }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Globe size={11} style={{ color: 'var(--accent)' }} />
                    <span>
                      Web sources
                      {msg.searchedQueries?.length ? ` (${msg.searchedQueries.join(', ')})` : ''}:
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                    {msg.webSources.slice(0, 4).map((src) => (
                      <button
                        key={src.url}
                        type="button"
                        className="context-chip enabled"
                        style={{ maxWidth: '100%' }}
                        onClick={() => void bridge.openExternal(src.url)}
                        title={src.title}
                      >
                        <ExternalLink size={10} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 160 }}>
                          {src.displayUrl || src.title}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ))
        )}

        {sending ? (
          <div className="ai-bubble assistant" style={{ opacity: 0.78 }}>
            Thinking with {enabledSnapshots.length} widget source
            {enabledSnapshots.length === 1 ? '' : 's'}
            {allowWebSearch ? ' + web search' : ''}...
          </div>
        ) : null}
      </div>

      {error ? (
        <div className="status-inline error" style={{ justifyContent: 'space-between', flexShrink: 0 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <AlertCircle size={14} />
            <span>{error}</span>
          </span>
          <button type="button" className="btn btn-sm" onClick={onOpenSettings}>
            <Settings size={12} /> Setup
          </button>
        </div>
      ) : null}

      {/* Input form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage();
        }}
        style={{ display: 'flex', gap: 7, flexShrink: 0 }}
      >
        <input
          className="input"
          placeholder="Ask anything, search the web, add/remove tasks, or customize Lifeboard..."
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          disabled={sending}
        />
        <button
          type="submit"
          className="btn btn-primary"
          disabled={sending || !draft.trim()}
          aria-label="Send message"
        >
          <Send size={14} />
        </button>
      </form>
    </div>
  );
};

export const AiChatWidgetSettings: React.FC<WidgetSettingsProps<AiChatWidgetConfig>> = ({
  config,
  onUpdateConfig,
  globalAi,
  onOpenGlobalSettings,
}) => {
  const effectiveProvider = (config.providerOverride || globalAi.provider) as AiProvider;
  const [models, setModels] = useState<AiModelOption[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);

  const loadModels = async () => {
    setLoadingModels(true);
    try {
      const baseUrl =
        effectiveProvider === 'openai'
          ? globalAi.openaiBaseUrl
          : effectiveProvider === 'ollama'
            ? globalAi.ollamaBaseUrl
            : undefined;
      const list = await bridge.listAiModels({ provider: effectiveProvider, baseUrl });
      setModels(list);
    } catch {
      setModels([]);
    } finally {
      setLoadingModels(false);
    }
  };

  useEffect(() => {
    void loadModels();
  }, [effectiveProvider]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="item-card field-row">
        <div>
          <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>
            Global Default: {globalAi.provider} ({globalAi.models[globalAi.provider]})
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            Configure API keys, Ollama URL, and default models in Customize → AI &amp; API Keys.
          </div>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={onOpenGlobalSettings}>
          AI &amp; Keys Settings
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <label className="field-label">
          Provider Override (optional)
          <select
            className="select"
            value={config.providerOverride || ''}
            onChange={(e) =>
              onUpdateConfig({
                providerOverride: e.target.value as AiProvider | '',
                modelOverride: '',
              })
            }
          >
            <option value="">Use Global Default ({globalAi.provider})</option>
            <option value="gemini">Google Gemini</option>
            <option value="openai">OpenAI / Compatible</option>
            <option value="anthropic">Anthropic Claude</option>
            <option value="ollama">Local Ollama</option>
          </select>
        </label>

        <div className="field-label">
          <div className="field-row">
            <span>Model Override (optional)</span>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              style={{ padding: '1px 6px', fontSize: '0.72rem' }}
              onClick={() => void loadModels()}
              disabled={loadingModels}
            >
              <RefreshCw size={11} /> {loadingModels ? '...' : 'Refresh'}
            </button>
          </div>
          {models.length > 0 ? (
            <select
              className="select"
              value={config.modelOverride ?? ''}
              onChange={(e) => onUpdateConfig({ modelOverride: e.target.value })}
            >
              <option value="">Use Global Model ({globalAi.models[effectiveProvider]})</option>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.displayName !== m.id ? `${m.displayName} (${m.id})` : m.id}
                </option>
              ))}
            </select>
          ) : (
            <input
              className="input"
              placeholder="Leave empty to use global model"
              value={config.modelOverride ?? ''}
              onChange={(e) => onUpdateConfig({ modelOverride: e.target.value })}
            />
          )}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <label className="field-row item-card">
          <div>
            <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>Live Web Search</div>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
              Let AI search the web automatically when needed.
            </div>
          </div>
          <input
            type="checkbox"
            checked={config.allowWebSearch !== false}
            onChange={(e) => onUpdateConfig({ allowWebSearch: e.target.checked })}
          />
        </label>

        <label className="field-row item-card">
          <div>
            <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>App Control Actions</div>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
              Let AI manage tasks, widgets, themes, dock mode, and Obsidian.
            </div>
          </div>
          <input
            type="checkbox"
            checked={config.allowAppActions !== false}
            onChange={(e) => onUpdateConfig({ allowAppActions: e.target.checked })}
          />
        </label>
      </div>

      <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="field-row">
          <div>
            <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>
              Conversation Memory ({Math.max(4, Math.min(100, config.maxMessages ?? 16))} messages)
            </div>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
              How many recent messages are saved across restarts and sent to the AI for context (default: 16).
            </div>
          </div>
          <input
            type="number"
            min={4}
            max={100}
            className="input"
            style={{ width: 78, textAlign: 'center' }}
            value={config.maxMessages ?? 16}
            onChange={(e) => {
              const val = Math.max(4, Math.min(100, Number(e.target.value) || 16));
              onUpdateConfig({ maxMessages: val });
            }}
          />
        </div>
        <input
          type="range"
          min={4}
          max={100}
          step={2}
          value={config.maxMessages ?? 16}
          onChange={(e) => onUpdateConfig({ maxMessages: Number(e.target.value) })}
        />
      </div>

      <label className="field-label">
        Custom System Instructions
        <textarea
          className="textarea"
          placeholder="e.g. Keep answers bullet-pointed and prioritize urgent meetings and tasks..."
          value={config.customSystemPrompt}
          onChange={(e) => onUpdateConfig({ customSystemPrompt: e.target.value })}
        />
      </label>

      <label className="field-row item-card">
        <span>Show Quick Prompt Suggestions</span>
        <input
          type="checkbox"
          checked={config.showQuickPrompts}
          onChange={(e) => onUpdateConfig({ showQuickPrompts: e.target.checked })}
        />
      </label>
    </div>
  );
};
