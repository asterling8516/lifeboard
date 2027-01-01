import React, { useEffect, useState } from 'react';
import { CheckSquare, Plus, Square, Trash2 } from 'lucide-react';
import { useDashboardContextBus } from '../state/contextBus';
import type { NotesWidgetConfig } from '../types/dashboard';
import type { WidgetComponentProps, WidgetSettingsProps } from './registry';

export const NotesWidget: React.FC<WidgetComponentProps<NotesWidgetConfig>> = ({
  widget,
  config,
  onUpdateConfig,
}) => {
  const [draft, setDraft] = useState('');
  const { publishSnapshot, removeSnapshot } = useDashboardContextBus();

  useEffect(() => {
    const summary =
      config.mode === 'text'
        ? config.text.trim() || '(Empty note)'
        : config.items.length === 0
          ? '(No checklist items)'
          : config.items
              .map((item) => `- [${item.done ? 'x' : ' '}] ${item.text}`)
              .join('\n');

    publishSnapshot({
      widgetId: widget.id,
      widgetType: 'notes',
      title: widget.title,
      updatedAt: new Date().toLocaleTimeString(),
      summary,
    });
  }, [config.mode, config.text, config.items, publishSnapshot, widget.id, widget.title]);

  useEffect(() => () => removeSnapshot(widget.id), [removeSnapshot, widget.id]);

  const addItem = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean) return;
    onUpdateConfig({
      items: [...config.items, { id: `n-${Date.now()}`, text: clean, done: false }],
    });
    setDraft('');
  };

  if (config.mode === 'text') {
    return (
      <textarea
        className="textarea"
        style={{ height: '100%', minHeight: 110, resize: 'none' }}
        placeholder="Jot down notes, ideas, or reminders (also readable by Lifeboard AI)..."
        value={config.text}
        onChange={(e) => onUpdateConfig({ text: e.target.value })}
      />
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 9, height: '100%' }}>
      <form onSubmit={addItem} style={{ display: 'flex', gap: 7 }}>
        <input
          className="input"
          placeholder="Add a quick task or reminder..."
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button type="submit" className="btn btn-primary btn-sm" aria-label="Add task">
          <Plus size={14} />
        </button>
      </form>

      <div className="item-list" style={{ gap: 6 }}>
        {config.items.map((item) => (
          <div
            key={item.id}
            className="item-card field-row"
            style={{ padding: '7px 10px', opacity: item.done ? 0.62 : 1 }}
          >
            <button
              type="button"
              className="btn-ghost"
              style={{
                border: 'none',
                background: 'transparent',
                color: 'inherit',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                textAlign: 'left',
                font: 'inherit',
                fontSize: '0.84rem',
                padding: 0,
                flex: 1,
              }}
              onClick={() =>
                onUpdateConfig({
                  items: config.items.map((it) =>
                    it.id === item.id ? { ...it, done: !it.done } : it
                  ),
                })
              }
            >
              {item.done ? (
                <CheckSquare size={15} style={{ color: 'var(--success)', flexShrink: 0 }} />
              ) : (
                <Square size={15} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
              )}
              <span style={{ textDecoration: item.done ? 'line-through' : 'none' }}>
                {item.text}
              </span>
            </button>
            <button
              type="button"
              className="btn btn-icon btn-ghost"
              style={{ width: 24, height: 24, color: 'var(--text-muted)' }}
              onClick={() =>
                onUpdateConfig({
                  items: config.items.filter((it) => it.id !== item.id),
                })
              }
              aria-label="Delete task"
            >
              <Trash2 size={12} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export const NotesWidgetSettings: React.FC<WidgetSettingsProps<NotesWidgetConfig>> = ({
  config,
  onUpdateConfig,
}) => {
  return (
    <label className="field-label">
      Scratchpad Mode
      <select
        className="select"
        value={config.mode}
        onChange={(e) => onUpdateConfig({ mode: e.target.value as 'checklist' | 'text' })}
      >
        <option value="checklist">Interactive Checklist</option>
        <option value="text">Freeform Text Scratchpad</option>
      </select>
    </label>
  );
};
