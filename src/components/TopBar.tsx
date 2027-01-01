import React, { useState } from 'react';
import {
  ArrowDownCircle,
  Check,
  Cloud,
  Edit3,
  FolderPlus,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Minus,
  Palette,
  PanelRightClose,
  Pin,
  PinOff,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { DashboardPage, UpdaterState } from '../types/dashboard';

interface TopBarProps {
  pages: DashboardPage[];
  activePageId: string;
  editMode: boolean;
  showTopBar: boolean;
  userName: string;
  alwaysOnTop: boolean;
  isMaximized: boolean;
  updater: UpdaterState;
  syncEnabled: boolean;
  syncBusy: boolean;
  onSelectPage: (pageId: string) => void;
  onAddPage: (name: string) => void;
  onRenamePage: (pageId: string, name: string) => void;
  onDeletePage: (pageId: string) => void;
  onToggleEditMode: () => void;
  onToggleAlwaysOnTop: () => void;
  onEnterDockMode: () => void;
  onWindowAction: (action: 'minimize' | 'maximize' | 'close') => void;
  onOpenCatalog: () => void;
  onOpenCustomize: () => void;
  onOpenUpdateAction: () => void;
  onQuickSync: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  pages,
  activePageId,
  editMode,
  showTopBar,
  userName,
  alwaysOnTop,
  isMaximized,
  updater,
  syncEnabled,
  syncBusy,
  onSelectPage,
  onAddPage,
  onRenamePage,
  onDeletePage,
  onToggleEditMode,
  onToggleAlwaysOnTop,
  onEnterDockMode,
  onWindowAction,
  onOpenCatalog,
  onOpenCustomize,
  onOpenUpdateAction,
  onQuickSync,
}) => {
  const [creatingPage, setCreatingPage] = useState(false);
  const [newPageName, setNewPageName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  if (!showTopBar) {
    return (
      <div className="floating-controls" role="toolbar" aria-label="Dashboard controls">
        <button
          type="button"
          className={`btn btn-sm ${editMode ? 'btn-primary' : 'btn-ghost'}`}
          onClick={onToggleEditMode}
          title="Edit Layout (Ctrl+E)"
        >
          {editMode ? <Check size={14} /> : <LayoutGrid size={14} />}
          {editMode ? 'Done' : 'Edit'}
        </button>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          onClick={onOpenCatalog}
          title="Add Widget"
        >
          <Plus size={14} />
        </button>
        <button
          type="button"
          className={`btn btn-sm ${alwaysOnTop ? 'btn-primary' : 'btn-ghost'}`}
          onClick={onToggleAlwaysOnTop}
          title={alwaysOnTop ? 'Always On Top enabled' : 'Pin Always On Top'}
        >
          {alwaysOnTop ? <Pin size={14} /> : <PinOff size={14} />}
        </button>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          onClick={onEnterDockMode}
          title="Collapse to Hover Rail Dock"
        >
          <PanelRightClose size={14} />
        </button>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          onClick={onOpenCustomize}
          title="Customize & Settings"
        >
          <SlidersHorizontal size={14} />
        </button>
      </div>
    );
  }

  const submitNewPage = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPageName.trim();
    if (trimmed) {
      onAddPage(trimmed);
      setNewPageName('');
      setCreatingPage(false);
    }
  };

  const submitRename = (e: React.FormEvent) => {
    e.preventDefault();
    if (renamingId && renameValue.trim()) {
      onRenamePage(renamingId, renameValue.trim());
    }
    setRenamingId(null);
  };

  return (
    <header className="top-bar">
      <div className="top-bar-left">
        <div className="brand-badge">
          <span className="brand-dot" aria-hidden="true">
            <Sparkles size={15} />
          </span>
          <span>{userName ? `${userName}'s Lifeboard` : 'Lifeboard'}</span>
        </div>

        <nav className="page-tabs" aria-label="Dashboard pages">
          {pages.map((page) => {
            const active = page.id === activePageId;
            if (renamingId === page.id) {
              return (
                <form key={page.id} onSubmit={submitRename} style={{ display: 'inline-flex', gap: 4 }}>
                  <input
                    className="input"
                    style={{ width: 120, padding: '4px 8px', fontSize: '0.82rem' }}
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    autoFocus
                    onBlur={submitRename}
                  />
                </form>
              );
            }
            return (
              <div key={page.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                <button
                  type="button"
                  className={`page-tab${active ? ' active' : ''}`}
                  onClick={() => onSelectPage(page.id)}
                  onDoubleClick={() => {
                    setRenamingId(page.id);
                    setRenameValue(page.name);
                  }}
                  title="Double-click to rename page"
                >
                  <span>{page.name}</span>
                  <span style={{ fontSize: '0.7rem', opacity: 0.6 }}>{page.widgets.length}</span>
                </button>
                {editMode && active && pages.length > 1 ? (
                  <button
                    type="button"
                    className="btn btn-icon btn-ghost"
                    style={{ width: 24, height: 24, color: 'var(--danger)' }}
                    title={`Delete "${page.name}" page`}
                    aria-label={`Delete ${page.name} page`}
                    onClick={() => onDeletePage(page.id)}
                  >
                    <Trash2 size={12} />
                  </button>
                ) : null}
              </div>
            );
          })}

          {creatingPage ? (
            <form onSubmit={submitNewPage} style={{ display: 'inline-flex', gap: 4 }}>
              <input
                className="input"
                style={{ width: 130, padding: '4px 8px', fontSize: '0.82rem' }}
                placeholder="Page name..."
                value={newPageName}
                onChange={(e) => setNewPageName(e.target.value)}
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setCreatingPage(false);
                }}
              />
              <button type="submit" className="btn btn-sm btn-primary">
                Add
              </button>
            </form>
          ) : (
            <button
              type="button"
              className="btn btn-icon btn-ghost"
              title="Create new dashboard page"
              aria-label="Create new dashboard page"
              onClick={() => setCreatingPage(true)}
            >
              <FolderPlus size={15} />
            </button>
          )}
        </nav>
      </div>

      <div className="top-bar-actions">
        {updater.phase === 'available' || updater.phase === 'downloaded' ? (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onOpenUpdateAction}
            title={`Lifeboard v${updater.availableVersion} is ${updater.phase === 'downloaded' ? 'ready to install' : 'available'}`}
          >
            <ArrowDownCircle size={14} />
            <span>
              {updater.phase === 'downloaded'
                ? `Install v${updater.availableVersion}`
                : `Update v${updater.availableVersion}`}
            </span>
          </button>
        ) : null}

        <button
          type="button"
          className="btn"
          onClick={onOpenCatalog}
        >
          <Plus size={15} />
          <span>Add Widget</span>
        </button>

        <button
          type="button"
          className={`btn${editMode ? ' btn-primary' : ''}`}
          onClick={onToggleEditMode}
          title="Toggle drag & resize mode (Ctrl+E)"
        >
          {editMode ? <Check size={15} /> : <Edit3 size={15} />}
          <span>{editMode ? 'Done Editing' : 'Edit Layout'}</span>
        </button>

        {syncEnabled ? (
          <button
            type="button"
            className="btn btn-icon"
            onClick={onQuickSync}
            disabled={syncBusy}
            title={syncBusy ? 'Syncing across devices...' : 'Sync dashboard now'}
            aria-label="Sync dashboard now"
          >
            <Cloud size={14} style={{ color: syncBusy ? 'var(--accent)' : undefined }} />
          </button>
        ) : null}

        <button
          type="button"
          className="btn"
          onClick={onOpenCustomize}
          title="Theme Studio, Colors, Dock & API Keys"
        >
          <Palette size={15} />
          <span>Customize</span>
        </button>

        <button
          type="button"
          className={`btn btn-icon${alwaysOnTop ? ' btn-primary' : ''}`}
          onClick={onToggleAlwaysOnTop}
          title={alwaysOnTop ? 'Always On Top (active — click to unpin)' : 'Keep Always On Top of all apps'}
          aria-label="Toggle Always On Top"
        >
          {alwaysOnTop ? <Pin size={14} /> : <PinOff size={14} />}
        </button>

        <button
          type="button"
          className="btn"
          onClick={onEnterDockMode}
          title="Collapse into floating vertical hover-rail docked on screen edge (Ctrl+Shift+L)"
        >
          <PanelRightClose size={15} />
          <span>Dock Rail</span>
        </button>

        <div className="window-controls" aria-label="Window controls">
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            onClick={() => onWindowAction('minimize')}
            title="Minimize"
            aria-label="Minimize window"
          >
            <Minus size={14} />
          </button>
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            onClick={() => onWindowAction('maximize')}
            title={isMaximized ? 'Restore window' : 'Maximize window'}
            aria-label={isMaximized ? 'Restore window' : 'Maximize window'}
          >
            {isMaximized ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>
          <button
            type="button"
            className="btn btn-icon btn-ghost window-close-btn"
            onClick={() => onWindowAction('close')}
            title="Close"
            aria-label="Close window"
          >
            <X size={14} />
          </button>
        </div>
      </div>
    </header>
  );
};
