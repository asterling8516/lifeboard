import React from 'react';
import {
  ArrowDownCircle,
  ExternalLink,
  RotateCw,
  Sparkles,
  X,
} from 'lucide-react';
import { bridge } from '../services/bridge';
import type { UpdaterState } from '../types/dashboard';

interface UpdateBannerProps {
  updater: UpdaterState;
  compact?: boolean;
  onDownload: () => void;
  onInstall: () => void;
  onDismiss: () => void;
}

function formatSpeed(bps?: number): string {
  if (!bps || bps <= 0) return '';
  if (bps < 1024 * 1024) return `${Math.round(bps / 1024)} KB/s`;
  return `${(bps / (1024 * 1024)).toFixed(1)} MB/s`;
}

export const UpdateBanner: React.FC<UpdateBannerProps> = ({
  updater,
  compact,
  onDownload,
  onInstall,
  onDismiss,
}) => {
  if (
    updater.phase !== 'available' &&
    updater.phase !== 'downloading' &&
    updater.phase !== 'downloaded'
  ) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        display: 'flex',
        flexDirection: compact ? 'column' : 'row',
        alignItems: compact ? 'stretch' : 'center',
        justifyContent: 'space-between',
        gap: 10,
        padding: compact ? '9px 11px' : '10px 16px',
        marginBottom: compact ? 0 : 14,
        borderRadius: 12,
        background: 'var(--accent-soft)',
        border: '1px solid color-mix(in oklab, var(--accent) 52%, transparent)',
        fontSize: compact ? '0.79rem' : '0.85rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 9, flex: 1, minWidth: 0 }}>
        <Sparkles size={16} style={{ color: 'var(--accent-strong)', flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          {updater.phase === 'available' ? (
            <div>
              <strong>Lifeboard v{updater.availableVersion}</strong> is available
              <span style={{ color: 'var(--text-secondary)' }}>
                {' '}
                (you have v{updater.currentVersion}).
              </span>
            </div>
          ) : null}

          {updater.phase === 'downloading' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div className="field-row">
                <strong>Downloading v{updater.availableVersion}...</strong>
                <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                  {updater.downloadPercent ?? 0}%
                  {updater.bytesPerSecond ? ` · ${formatSpeed(updater.bytesPerSecond)}` : ''}
                </span>
              </div>
              <div
                style={{
                  height: 6,
                  borderRadius: 999,
                  background: 'rgba(var(--surface-2-rgb), 0.85)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${updater.downloadPercent ?? 0}%`,
                    height: '100%',
                    background: 'var(--accent)',
                    transition: 'width 180ms ease',
                  }}
                />
              </div>
            </div>
          ) : null}

          {updater.phase === 'downloaded' ? (
            <div>
              <strong>Lifeboard v{updater.availableVersion}</strong> is downloaded and ready to
              install.
            </div>
          ) : null}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
        {updater.phase === 'available' ? (
          <>
            <button type="button" className="btn btn-primary btn-sm" onClick={onDownload}>
              {updater.canAutoInstall ? (
                <>
                  <ArrowDownCircle size={13} /> Download Update
                </>
              ) : (
                <>
                  <ExternalLink size={13} /> Get Release
                </>
              )}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => void bridge.openExternal(updater.releaseUrl)}
              title="View changelog on GitHub"
            >
              Notes
            </button>
          </>
        ) : null}

        {updater.phase === 'downloaded' ? (
          <button type="button" className="btn btn-primary btn-sm" onClick={onInstall}>
            <RotateCw size={13} /> Restart &amp; Install
          </button>
        ) : null}

        {updater.phase !== 'downloading' ? (
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            style={{ width: 26, height: 26 }}
            onClick={onDismiss}
            aria-label="Dismiss update notification"
          >
            <X size={14} />
          </button>
        ) : null}
      </div>
    </div>
  );
};
