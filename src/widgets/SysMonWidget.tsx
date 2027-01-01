import React, { useCallback, useEffect, useState } from 'react';
import { Clock, Cpu, HardDrive, MemoryStick, Network, Server } from 'lucide-react';
import { bridge } from '../services/bridge';
import { useDashboardContextBus } from '../state/contextBus';
import type { SysMonWidgetConfig, SystemMetricsSnapshot } from '../types/dashboard';
import type { WidgetComponentProps, WidgetSettingsProps } from './registry';

function formatUptime(sec: number): string {
  const days = Math.floor(sec / 86400);
  const hrs = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (days > 0) return `${days}d ${hrs}h`;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

function barColor(pct: number): string {
  if (pct >= 88) return '#f43f5e';
  if (pct >= 70) return '#f59e0b';
  return 'var(--accent)';
}

export const SysMonWidget: React.FC<WidgetComponentProps<SysMonWidgetConfig>> = ({
  widget,
  config,
}) => {
  const [metrics, setMetrics] = useState<SystemMetricsSnapshot | null>(null);
  const { publishSnapshot, removeSnapshot } = useDashboardContextBus();

  const poll = useCallback(async () => {
    try {
      const m = await bridge.getSystemMetrics();
      setMetrics(m);
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    void poll();
    const timer = window.setInterval(
      () => void poll(),
      Math.max(2, config.refreshSeconds || 3) * 1000
    );
    return () => window.clearInterval(timer);
  }, [poll, config.refreshSeconds]);

  // Publish summary periodically (throttled by coarse 5% buckets so context doesn't spam)
  const cpuBucket = metrics ? Math.round(metrics.cpuPercent / 5) * 5 : 0;
  const memBucket = metrics ? Math.round(metrics.memPercent / 5) * 5 : 0;

  useEffect(() => {
    if (!metrics) return;
    const diskLines = metrics.disks.map(
      (d) => `${d.mount} ${d.usedGb}/${d.totalGb} GB (${d.percent}%)`
    );
    publishSnapshot({
      widgetId: widget.id,
      widgetType: 'sysmon',
      title: widget.title,
      updatedAt: new Date(metrics.sampledAt).toLocaleTimeString(),
      summary: [
        `Host: ${metrics.hostname} (${metrics.platform} ${metrics.arch}, IP ${metrics.localIp}, uptime ${formatUptime(metrics.uptimeSeconds)})`,
        `CPU: ${metrics.cpuPercent}% (${metrics.cpuCores} cores, ${metrics.cpuModel})`,
        `RAM: ${metrics.memUsedGb} / ${metrics.memTotalGb} GB (${metrics.memPercent}%)`,
        diskLines.length ? `Disks: ${diskLines.join(' | ')}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    });
  }, [cpuBucket, memBucket, metrics?.disks.length, publishSnapshot, widget.id, widget.title]);

  useEffect(() => () => removeSnapshot(widget.id), [removeSnapshot, widget.id]);

  if (!metrics) {
    return <div style={{ color: 'var(--text-secondary)', fontSize: '0.84rem' }}>Sampling system metrics...</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Host & Uptime pills */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
        <span className="pill">
          <Server size={11} style={{ color: 'var(--accent)' }} />
          {metrics.hostname}
        </span>
        <span className="pill">
          <Clock size={11} /> Up {formatUptime(metrics.uptimeSeconds)}
        </span>
        {config.showNetwork !== false ? (
          <span className="pill">
            <Network size={11} /> {metrics.localIp}
          </span>
        ) : null}
      </div>

      {/* CPU & RAM */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
        <div className="item-card" style={{ padding: '9px 11px' }}>
          <div className="field-row" style={{ marginBottom: 6 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              <Cpu size={14} style={{ color: 'var(--accent)' }} /> CPU ({metrics.cpuCores}c)
            </span>
            <strong style={{ fontSize: '0.96rem', fontVariantNumeric: 'tabular-nums' }}>
              {metrics.cpuPercent}%
            </strong>
          </div>
          <div style={{ height: 6, borderRadius: 999, background: 'rgba(var(--surface-2-rgb), 0.9)', overflow: 'hidden' }}>
            <div
              style={{
                width: `${metrics.cpuPercent}%`,
                height: '100%',
                background: barColor(metrics.cpuPercent),
                transition: 'width 350ms ease',
              }}
            />
          </div>
          <div
            style={{
              fontSize: '0.69rem',
              color: 'var(--text-muted)',
              marginTop: 5,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
            title={metrics.cpuModel}
          >
            {metrics.cpuModel}
          </div>
        </div>

        <div className="item-card" style={{ padding: '9px 11px' }}>
          <div className="field-row" style={{ marginBottom: 6 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              <MemoryStick size={14} style={{ color: 'var(--accent)' }} /> Memory
            </span>
            <strong style={{ fontSize: '0.96rem', fontVariantNumeric: 'tabular-nums' }}>
              {metrics.memPercent}%
            </strong>
          </div>
          <div style={{ height: 6, borderRadius: 999, background: 'rgba(var(--surface-2-rgb), 0.9)', overflow: 'hidden' }}>
            <div
              style={{
                width: `${metrics.memPercent}%`,
                height: '100%',
                background: barColor(metrics.memPercent),
                transition: 'width 350ms ease',
              }}
            />
          </div>
          <div style={{ fontSize: '0.69rem', color: 'var(--text-muted)', marginTop: 5 }}>
            {metrics.memUsedGb} GB / {metrics.memTotalGb} GB
          </div>
        </div>
      </div>

      {/* Disks */}
      {config.showDisks !== false && metrics.disks.length > 0 ? (
        <div className="item-list" style={{ gap: 6 }}>
          {metrics.disks.map((d) => (
            <div key={d.mount} className="item-card" style={{ padding: '7px 10px' }}>
              <div className="field-row" style={{ fontSize: '0.78rem', marginBottom: 4 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
                  <HardDrive size={12} style={{ color: 'var(--accent)' }} />
                  {d.mount}
                </span>
                <span style={{ color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
                  {d.usedGb} / {d.totalGb} GB ({d.percent}%)
                </span>
              </div>
              <div style={{ height: 5, borderRadius: 999, background: 'rgba(var(--surface-2-rgb), 0.9)', overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${d.percent}%`,
                    height: '100%',
                    background: barColor(d.percent),
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
};

export const SysMonWidgetSettings: React.FC<WidgetSettingsProps<SysMonWidgetConfig>> = ({
  config,
  onUpdateConfig,
}) => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <label className="field-label">
        Refresh Interval (seconds)
        <input
          type="number"
          min={2}
          max={30}
          className="input"
          value={config.refreshSeconds || 3}
          onChange={(e) => onUpdateConfig({ refreshSeconds: Number(e.target.value) || 3 })}
        />
      </label>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <label className="field-row item-card">
          <span>Show Disk Usage</span>
          <input
            type="checkbox"
            checked={config.showDisks !== false}
            onChange={(e) => onUpdateConfig({ showDisks: e.target.checked })}
          />
        </label>
        <label className="field-row item-card">
          <span>Show Local IP</span>
          <input
            type="checkbox"
            checked={config.showNetwork !== false}
            onChange={(e) => onUpdateConfig({ showNetwork: e.target.checked })}
          />
        </label>
      </div>
    </div>
  );
};
