import React from 'react';
import { Settings, Trash2 } from 'lucide-react';
import type { AiGlobalSettings, WidgetInstance } from '../types/dashboard';
import { getWidgetDefinition } from '../widgets/registry';
import { ModalDialog } from './ModalDialog';

interface WidgetSettingsModalProps {
  widget: WidgetInstance | null;
  globalAi: AiGlobalSettings;
  onClose: () => void;
  onUpdateWidget: (widgetId: string, partial: Partial<WidgetInstance>) => void;
  onUpdateWidgetConfig: (widgetId: string, partial: Record<string, unknown>) => void;
  onRemoveWidget: (widgetId: string) => void;
  onOpenGlobalSettings: () => void;
}

export const WidgetSettingsModal: React.FC<WidgetSettingsModalProps> = ({
  widget,
  globalAi,
  onClose,
  onUpdateWidget,
  onUpdateWidgetConfig,
  onRemoveWidget,
  onOpenGlobalSettings,
}) => {
  if (!widget) {
    return (
      <ModalDialog open={false} onClose={onClose} title="Widget Settings">
        <div />
      </ModalDialog>
    );
  }

  const def = getWidgetDefinition(widget.type);
  const SettingsComponent = def.settingsComponent;

  return (
    <ModalDialog
      open={Boolean(widget)}
      onClose={onClose}
      wide
      title={
        <>
          <Settings size={17} style={{ color: 'var(--accent)' }} />
          <span>{widget.title} — Settings</span>
        </>
      }
      footer={
        <div style={{ display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center' }}>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => {
              onRemoveWidget(widget.id);
              onClose();
            }}
          >
            <Trash2 size={14} />
            Remove Widget
          </button>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div
          className="item-card"
          style={{ display: 'grid', gridTemplateColumns: '1fr 120px auto', gap: 12, alignItems: 'end' }}
        >
          <label className="field-label">
            Widget Title
            <input
              className="input"
              value={widget.title}
              onChange={(e) => onUpdateWidget(widget.id, { title: e.target.value })}
            />
          </label>

          <label className="field-label">
            Card Accent
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input
                type="color"
                value={widget.customAccent || '#6366f1'}
                onChange={(e) => onUpdateWidget(widget.id, { customAccent: e.target.value })}
                style={{ width: 32, height: 32, border: 'none', background: 'transparent', cursor: 'pointer' }}
              />
              {widget.customAccent ? (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => onUpdateWidget(widget.id, { customAccent: undefined })}
                >
                  Reset
                </button>
              ) : null}
            </div>
          </label>

          <label className="field-label" style={{ flexDirection: 'row', alignItems: 'center', gap: 7, paddingBottom: 6 }}>
            <input
              type="checkbox"
              checked={Boolean(widget.hideHeader)}
              onChange={(e) => onUpdateWidget(widget.id, { hideHeader: e.target.checked })}
            />
            Hide header bar
          </label>
        </div>

        <SettingsComponent
          widget={widget}
          config={widget.config}
          onUpdateConfig={(partial) =>
            onUpdateWidgetConfig(widget.id, partial as Record<string, unknown>)
          }
          globalAi={globalAi}
          onOpenGlobalSettings={() => {
            onClose();
            onOpenGlobalSettings();
          }}
        />
      </div>
    </ModalDialog>
  );
};
