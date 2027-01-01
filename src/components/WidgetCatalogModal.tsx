import React, { useState } from 'react';
import { LayoutGrid, Plus, Search } from 'lucide-react';
import type { WidgetType } from '../types/dashboard';
import { WIDGET_DEFINITIONS } from '../widgets/registry';
import { ModalDialog } from './ModalDialog';

interface WidgetCatalogModalProps {
  open: boolean;
  onClose: () => void;
  onAddWidget: (type: WidgetType) => void;
}

export const WidgetCatalogModal: React.FC<WidgetCatalogModalProps> = ({
  open,
  onClose,
  onAddWidget,
}) => {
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

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      wide
      title={
        <>
          <LayoutGrid size={18} style={{ color: 'var(--accent)' }} />
          <span>Add Widget to Dashboard</span>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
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
              placeholder="Search widgets..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
          </div>

          <div className="seg-tabs">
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
            gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))',
            gap: 12,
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
                  gap: 12,
                  padding: 14,
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                    <div
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 10,
                        background: 'var(--accent-soft)',
                        color: 'var(--accent)',
                        display: 'grid',
                        placeItems: 'center',
                      }}
                    >
                      <Icon size={18} />
                    </div>
                    <div>
                      <div style={{ fontWeight: 650, fontSize: '0.92rem' }}>{def.name}</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        {def.category} · {def.defaultSize.w}×{def.defaultSize.h}
                      </div>
                    </div>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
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
      </div>
    </ModalDialog>
  );
};
