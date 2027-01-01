import React, { useState } from 'react';
import { Eye, EyeOff, LayoutGrid, Plus, Search, Settings, Trash2 } from 'lucide-react';
import type { WidgetInstance, WidgetType } from '../types/dashboard';
import { getWidgetDefinition, WIDGET_DEFINITIONS } from '../widgets/registry';
import { ModalDialog } from './ModalDialog';

interface WidgetCatalogModalProps {
  open: boolean;
  onClose: () => void;
  pageWidgets: WidgetInstance[];
  onAddWidget: (type: WidgetType) => void;
  onToggleWidgetHidden: (widgetId: string, hidden: boolean) => void;
  onOpenWidgetSettings: (widgetId: string) => void;
  onRemoveWidget: (widgetId: string) => void;
}

export const WidgetCatalogModal: React.FC<WidgetCatalogModalProps> = ({
  open,
  onClose,
  pageWidgets,
  onAddWidget,
  onToggleWidgetHidden,
  onOpenWidgetSettings,
  onRemoveWidget,
}) => {
  const [modeTab, setModeTab] = useState<'catalog' | 'manage'>('catalog');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('All');

  const categories = ['All', ...Array.from(new Set(WIDGET_DEFINITIONS.map((w) => w.category)))];

  const filtered = WIDGET_DEFINITIONS.filter((w) => {
    const matchCat = category === 'All' || w.category === category;
    const q = query.trim().toLowerCase();
    const matchQ =
      !q ||
      w.name.toLowerCase().includes(q) ||
      w.description.toLowerCase().includes(q) ||
      w.category.toLowerCase().includes(q);
    return matchCat && matchQ;
  });

  const hiddenCount = pageWidgets.filter((w) => w.hidden).length;

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      wide
      title={
        <>
          <LayoutGrid size={18} style={{ color: 'var(--accent)' }} />
          <span>Widgets — Add or Toggle On/Off</span>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="field-row" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div className="seg-tabs">
            <button
              type="button"
              className={`seg-tab${modeTab === 'catalog' ? ' active' : ''}`}
              onClick={() => setModeTab('catalog')}
            >
              Add New Widget ({WIDGET_DEFINITIONS.length})
            </button>
            <button
              type="button"
              className={`seg-tab${modeTab === 'manage' ? ' active' : ''}`}
              onClick={() => setModeTab('manage')}
            >
              Manage This Page ({pageWidgets.length}
              {hiddenCount > 0 ? `, ${hiddenCount} off` : ''})
            </button>
          </div>
        </div>

        {modeTab === 'catalog' ? (
          <>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ position: 'relative', flex: '1 1 220px' }}>
                <Search
                  size={14}
                  style={{
                    position: 'absolute',
                    left: 11,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-muted)',
                  }}
                />
                <input
                  className="input"
                  style={{ paddingLeft: 32 }}
                  placeholder="Search widgets (Discord, Dice, Spotify, Uptime, PC Monitor...)"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  autoFocus
                />
              </div>

              <div className="seg-tabs" style={{ flexWrap: 'wrap' }}>
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`seg-tab${category === cat ? ' active' : ''}`}
                    onClick={() => setCategory(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(225px, 1fr))',
                gap: 11,
              }}
            >
              {filtered.map((def) => {
                const Icon = def.icon;
                return (
                  <div
                    key={def.type}
                    className="item-card"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: 11,
                      padding: 13,
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 7 }}>
                        <div
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: 10,
                            background: 'var(--accent-soft)',
                            color: 'var(--accent)',
                            display: 'grid',
                            placeItems: 'center',
                            flexShrink: 0,
                          }}
                        >
                          <Icon size={17} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 650, fontSize: '0.9rem' }}>{def.name}</div>
                          <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)' }}>
                            {def.category} · {def.defaultSize.w}×{def.defaultSize.h}
                          </div>
                        </div>
                      </div>
                      <p style={{ margin: 0, fontSize: '0.79rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                        {def.description}
                      </p>
                    </div>

                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        onAddWidget(def.type);
                        onClose();
                      }}
                    >
                      <Plus size={14} />
                      Add to Page
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Turn widgets <strong>Off</strong> to hide them from your dashboard without losing
              their saved settings, accounts, or feeds. Turn them back <strong>On</strong> anytime.
            </p>

            {pageWidgets.length === 0 ? (
              <div className="item-card" style={{ color: 'var(--text-muted)', fontSize: '0.84rem' }}>
                No widgets on this page yet.
              </div>
            ) : (
              <div className="item-list" style={{ gap: 8 }}>
                {pageWidgets.map((w) => {
                  const def = getWidgetDefinition(w.type);
                  const Icon = def.icon;
                  const isHidden = Boolean(w.hidden);
                  return (
                    <div
                      key={w.id}
                      className="item-card field-row"
                      style={{ opacity: isHidden ? 0.65 : 1, padding: '10px 12px' }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <Icon size={16} style={{ color: isHidden ? 'var(--text-muted)' : 'var(--accent)', flexShrink: 0 }} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{w.title}</div>
                          <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                            {def.name} · {isHidden ? 'Hidden (Off)' : 'Visible (On)'}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                        <button
                          type="button"
                          className={`btn btn-sm${isHidden ? '' : ' btn-primary'}`}
                          onClick={() => onToggleWidgetHidden(w.id, !isHidden)}
                        >
                          {isHidden ? <Eye size={13} /> : <EyeOff size={13} />}
                          <span>{isHidden ? 'Turn On' : 'Turn Off'}</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-icon btn-ghost"
                          title="Configure widget"
                          onClick={() => {
                            onClose();
                            onOpenWidgetSettings(w.id);
                          }}
                        >
                          <Settings size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-icon btn-ghost"
                          style={{ color: 'var(--danger)' }}
                          title="Permanently delete widget"
                          onClick={() => onRemoveWidget(w.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </ModalDialog>
  );
};
