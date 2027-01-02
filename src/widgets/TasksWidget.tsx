import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Circle,
  Flag,
  Plus,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react';
import { useDashboardContextBus } from '../state/contextBus';
import type { TaskItem, TaskPriority, TasksWidgetConfig } from '../types/dashboard';
import type { WidgetComponentProps, WidgetSettingsProps } from './registry';

const PRIORITY_META: Record<
  TaskPriority,
  { label: string; color: string; bg: string; border: string; order: number }
> = {
  high: {
    label: 'High',
    color: '#fda4af',
    bg: 'color-mix(in oklab, #f43f5e 16%, transparent)',
    border: 'color-mix(in oklab, #f43f5e 42%, transparent)',
    order: 0,
  },
  medium: {
    label: 'Med',
    color: '#fcd34d',
    bg: 'color-mix(in oklab, #f59e0b 15%, transparent)',
    border: 'color-mix(in oklab, #f59e0b 40%, transparent)',
    order: 1,
  },
  low: {
    label: 'Low',
    color: '#7dd3fc',
    bg: 'color-mix(in oklab, #38bdf8 14%, transparent)',
    border: 'color-mix(in oklab, #38bdf8 36%, transparent)',
    order: 2,
  },
};

function todayIsoDate(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function nextPriority(p: TaskPriority): TaskPriority {
  if (p === 'low') return 'medium';
  if (p === 'medium') return 'high';
  return 'low';
}

export const TasksWidget: React.FC<WidgetComponentProps<TasksWidgetConfig>> = ({
  widget,
  config,
  onUpdateConfig,
}) => {
  const [filter, setFilter] = useState<TasksWidgetConfig['defaultFilter']>(
    config.defaultFilter || 'active'
  );
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [dueDate, setDueDate] = useState('');
  const [category, setCategory] = useState('');
  const [showExtras, setShowExtras] = useState(false);

  const { publishSnapshot, removeSnapshot, emitActivity } = useDashboardContextBus();

  const items = config.items ?? [];
  const activeCount = items.filter((i) => !i.done).length;
  const completedCount = items.filter((i) => i.done).length;

  // Publish exact tasks with IDs so Lifeboard AI can read, complete, or remove them accurately
  useEffect(() => {
    const lines = items.map(
      (t) =>
        `- [${t.done ? 'x' : ' '}] (id=${t.id}) ${t.title} [priority=${t.priority}${t.dueDate ? `, due=${t.dueDate}` : ''}${t.category ? `, tag=${t.category}` : ''}]`
    );
    publishSnapshot({
      widgetId: widget.id,
      widgetType: 'tasks',
      title: widget.title,
      updatedAt: new Date().toLocaleTimeString(),
      summary: [
        `Tasks (${activeCount} active, ${completedCount} completed):`,
        lines.length ? lines.join('\n') : '(No tasks yet)',
      ].join('\n'),
    });
  }, [items, activeCount, completedCount, publishSnapshot, widget.id, widget.title]);

  useEffect(() => () => removeSnapshot(widget.id), [removeSnapshot, widget.id]);

  const visibleItems = useMemo(() => {
    const filtered = items.filter((t) => {
      if (filter === 'active') return !t.done;
      if (filter === 'completed') return t.done;
      return true;
    });
    return [...filtered].sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
        return a.dueDate.localeCompare(b.dueDate);
      }
      if (a.dueDate && !b.dueDate) return -1;
      if (!a.dueDate && b.dueDate) return 1;
      return PRIORITY_META[a.priority].order - PRIORITY_META[b.priority].order;
    });
  }, [items, filter]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = title.trim();
    if (!clean) return;
    const nextItem: TaskItem = {
      id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: clean,
      done: false,
      priority,
      dueDate: dueDate || undefined,
      category: category.trim() || undefined,
      createdAt: new Date().toISOString(),
      addedBy: 'user',
    };
    onUpdateConfig({ items: [nextItem, ...items] });
    emitActivity({ kind: 'task-added', widgetType: 'tasks', title: clean });
    setTitle('');
    setDueDate('');
    setCategory('');
    setShowExtras(false);
  };

  const toggleDone = (id: string) => {
    const target = items.find((t) => t.id === id);
    onUpdateConfig({
      items: items.map((t) => (t.id === id ? { ...t, done: !t.done } : t)),
    });
    if (target && !target.done) {
      emitActivity({ kind: 'task-completed', widgetType: 'tasks', title: target.title });
    }
  };

  const cycleTaskPriority = (id: string) => {
    onUpdateConfig({
      items: items.map((t) =>
        t.id === id ? { ...t, priority: nextPriority(t.priority) } : t
      ),
    });
  };

  const deleteTask = (id: string) => {
    onUpdateConfig({
      items: items.filter((t) => t.id !== id),
    });
  };

  const clearCompleted = () => {
    onUpdateConfig({
      items: items.filter((t) => !t.done),
    });
  };

  const today = todayIsoDate();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
      {/* Quick Add Form */}
      <form onSubmit={handleAdd} style={{ display: 'flex', flexDirection: 'column', gap: 7, flexShrink: 0 }}>
        <div style={{ display: 'flex', gap: 6 }}>
          <input
            className="input"
            placeholder="Add a task (or ask Lifeboard AI to add one)..."
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onFocus={() => setShowExtras(true)}
          />
          <button
            type="submit"
            className="btn btn-primary btn-sm"
            disabled={!title.trim()}
            aria-label="Add task"
          >
            <Plus size={14} />
          </button>
        </div>

        {showExtras ? (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              className="select"
              style={{ width: 'auto', padding: '4px 8px', fontSize: '0.76rem' }}
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              aria-label="Task priority"
            >
              <option value="low">Low Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="high">High Priority</option>
            </select>

            <input
              type="date"
              className="input"
              style={{ width: 'auto', padding: '4px 8px', fontSize: '0.76rem' }}
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              aria-label="Due date"
            />

            <input
              className="input"
              style={{ flex: '1 1 90px', padding: '4px 8px', fontSize: '0.76rem' }}
              placeholder="Tag (e.g. Work)"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
          </div>
        ) : null}
      </form>

      {/* Filter Tabs */}
      <div className="field-row" style={{ gap: 6, flexWrap: 'wrap', flexShrink: 0 }}>
        <div className="seg-tabs">
          <button
            type="button"
            className={`seg-tab${filter === 'active' ? ' active' : ''}`}
            onClick={() => setFilter('active')}
          >
            Active ({activeCount})
          </button>
          <button
            type="button"
            className={`seg-tab${filter === 'completed' ? ' active' : ''}`}
            onClick={() => setFilter('completed')}
          >
            Done ({completedCount})
          </button>
          <button
            type="button"
            className={`seg-tab${filter === 'all' ? ' active' : ''}`}
            onClick={() => setFilter('all')}
          >
            All
          </button>
        </div>

        {completedCount > 0 ? (
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}
            onClick={clearCompleted}
          >
            Clear Done
          </button>
        ) : null}
      </div>

      {/* Task Items */}
      <div className="item-list" style={{ gap: 6, flex: 1, minHeight: 0, overflowY: 'auto' }}>
        {visibleItems.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', fontSize: '0.82rem', padding: '6px 2px' }}>
            {filter === 'active'
              ? 'All caught up! Add a task above or ask Lifeboard AI to create one.'
              : 'No tasks in this view.'}
          </div>
        ) : (
          visibleItems.map((task) => {
            const pMeta = PRIORITY_META[task.priority || 'medium'];
            const isOverdue = Boolean(!task.done && task.dueDate && task.dueDate < today);
            return (
              <div
                key={task.id}
                className="item-card"
                style={{
                  padding: '8px 10px',
                  opacity: task.done ? 0.62 : 1,
                  borderLeft: `3px solid ${task.done ? 'var(--success)' : pMeta.border}`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{
                      border: 'none',
                      background: 'transparent',
                      padding: 0,
                      marginTop: 1,
                      cursor: 'pointer',
                      color: task.done ? 'var(--success)' : 'var(--text-muted)',
                      flexShrink: 0,
                    }}
                    onClick={() => toggleDone(task.id)}
                    aria-label={task.done ? `Mark "${task.title}" incomplete` : `Complete "${task.title}"`}
                  >
                    {task.done ? <CheckCircle2 size={16} /> : <Circle size={16} />}
                  </button>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: '0.85rem',
                        fontWeight: 550,
                        textDecoration: task.done ? 'line-through' : 'none',
                        wordBreak: 'break-word',
                      }}
                    >
                      {task.title}
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 5,
                        marginTop: 5,
                        alignItems: 'center',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => cycleTaskPriority(task.id)}
                        title="Click to cycle priority"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 3,
                          padding: '1px 6px',
                          borderRadius: 999,
                          fontSize: '0.68rem',
                          fontWeight: 600,
                          color: pMeta.color,
                          background: pMeta.bg,
                          border: `1px solid ${pMeta.border}`,
                          cursor: 'pointer',
                        }}
                      >
                        <Flag size={9} />
                        {pMeta.label}
                      </button>

                      {task.dueDate ? (
                        <span
                          className="pill"
                          style={{
                            padding: '1px 6px',
                            fontSize: '0.68rem',
                            color: isOverdue ? '#fda4af' : undefined,
                            borderColor: isOverdue ? 'var(--danger)' : undefined,
                          }}
                        >
                          {isOverdue ? <AlertCircle size={10} /> : <Calendar size={10} />}
                          {task.dueDate === today ? 'Today' : task.dueDate}
                        </span>
                      ) : null}

                      {task.category ? (
                        <span className="pill" style={{ padding: '1px 6px', fontSize: '0.68rem' }}>
                          <Tag size={9} />
                          {task.category}
                        </span>
                      ) : null}

                      {task.addedBy === 'ai' ? (
                        <span
                          className="pill"
                          style={{
                            padding: '1px 6px',
                            fontSize: '0.66rem',
                            color: 'var(--accent-strong)',
                          }}
                          title="Added by Lifeboard AI"
                        >
                          <Sparkles size={9} /> AI
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <button
                    type="button"
                    className="btn btn-icon btn-ghost"
                    style={{ width: 24, height: 24, color: 'var(--text-muted)', flexShrink: 0 }}
                    onClick={() => deleteTask(task.id)}
                    aria-label={`Delete task ${task.title}`}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export const TasksWidgetSettings: React.FC<WidgetSettingsProps<TasksWidgetConfig>> = ({
  config,
  onUpdateConfig,
}) => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
        Lifeboard AI can read, add, complete, and remove tasks in this widget directly when you ask
        it in chat (for example: <em>"Add a high priority task to renew my domain by Friday"</em> or{' '}
        <em>"Remove the dentist task"</em>).
      </p>

      <label className="field-label">
        Default Filter View
        <select
          className="select"
          value={config.defaultFilter || 'active'}
          onChange={(e) =>
            onUpdateConfig({
              defaultFilter: e.target.value as TasksWidgetConfig['defaultFilter'],
            })
          }
        >
          <option value="active">Active Tasks</option>
          <option value="all">All Tasks</option>
          <option value="completed">Completed Tasks</option>
        </select>
      </label>
    </div>
  );
};
