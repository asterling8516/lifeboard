import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cpu,
  HardDrive,
  HelpCircle,
  MemoryStick,
  Plus,
  RefreshCw,
  Server,
  Thermometer,
  Trash2,
  XCircle,
} from 'lucide-react';
import { bridge } from '../services/bridge';
import { useDashboardContextBus } from '../state/contextBus';
import type {
  RemoteServerConfig,
  RemoteServerMetrics,
  ServerMonitorWidgetConfig,
  ServerProtocol,
} from '../types/dashboard';
import type { WidgetComponentProps, WidgetSettingsProps } from './registry';

const PROTOCOL_LABELS: Record<ServerProtocol, string> = {
  proxmox: 'Proxmox VE',
  'lifeboard-agent': 'Lifeboard Agent',
  glances: 'Glances',
  netdata: 'Netdata',
};

function formatUptime(sec?: number): string {
  if (!sec || sec <= 0) return '';
  const days = Math.floor(sec / 86400);
  const hrs = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (days > 0) return `${days}d ${hrs}h`;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

function barColor(pct: number): string {
  if (pct >= 88) return '#f43f5e';
  if (pct >= 72) return '#f59e0b';
  return 'var(--accent)';
}

export const ServerMonitorWidget: React.FC<WidgetComponentProps<ServerMonitorWidgetConfig>> = ({
  widget,
  config,
  onOpenSettings,
}) => {
  const [hosts, setHosts] = useState<RemoteServerMetrics[]>([]);
  const [loading, setLoading] = useState(false);
  const [expandedGuests, setExpandedGuests] = useState<Record<string, boolean>>({});
  const { publishSnapshot, removeSnapshot } = useDashboardContextBus();

  const pollAll = useCallback(async () => {
    if ((config.hosts ?? []).length === 0) {
      setHosts([]);
      return;
    }
    setLoading(true);
    try {
      const res = await bridge.pollRemoteServers(config.hosts);
      setHosts(res.hosts);

      const onlineCount = res.hosts.filter((h) => h.online).length;
      const lines = res.hosts.map((h) => {
        if (!h.online) return `- ${h.name} (${PROTOCOL_LABELS[h.protocol]}): OFFLINE (${h.error || 'unreachable'})`;
        const parts = [
          h.cpuPercent !== undefined ? `CPU ${h.cpuPercent}%` : '',
          h.memPercent !== undefined
            ? `RAM ${h.memPercent}%${h.memUsedGb !== undefined && h.memTotalGb !== undefined ? ` (${h.memUsedGb}/${h.memTotalGb}GB)` : ''}`
            : '',
          h.diskPercent !== undefined ? `Disk ${h.diskPercent}%` : '',
          h.tempC !== undefined ? `Temp ${h.tempC}°C` : '',
          h.proxmox
            ? `VMs ${h.proxmox.vmsRunning}/${h.proxmox.vmsTotal}, LXCs ${h.proxmox.lxcRunning}/${h.proxmox.lxcTotal}`
            : '',
        ].filter(Boolean);
        return `- ${h.name} (${PROTOCOL_LABELS[h.protocol]}): ONLINE — ${parts.join(', ')}`;
      });

      publishSnapshot({
        widgetId: widget.id,
        widgetType: 'servers',
        title: widget.title,
        updatedAt: new Date(res.checkedAt).toLocaleTimeString(),
        summary: [
          `Network & Server Monitor: ${onlineCount}/${res.hosts.length} hosts online`,
          lines.join('\n'),
        ].join('\n'),
      });
    } finally {
      setLoading(false);
    }
  }, [config.hosts, publishSnapshot, widget.id, widget.title]);

  useEffect(() => {
    void pollAll();
    const timer = window.setInterval(
      () => void pollAll(),
      Math.max(5, config.refreshSeconds || 15) * 1000
    );
    return () => window.clearInterval(timer);
  }, [pollAll, config.refreshSeconds]);

  useEffect(() => () => removeSnapshot(widget.id), [removeSnapshot, widget.id]);

  if ((config.hosts ?? []).length === 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
        <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Monitor remote PCs and servers across your network using <strong>Proxmox VE</strong>,{' '}
          <strong>Lifeboard Mini-Agent</strong>, <strong>Glances</strong>, or{' '}
          <strong>Netdata</strong>—all in one unified view.
        </p>
        <button type="button" className="btn btn-primary btn-sm" onClick={onOpenSettings}>
          <Plus size={14} /> Add Servers &amp; PCs
        </button>
      </div>
    );
  }

  const onlineCount = hosts.filter((h) => h.online).length;
  const offlineCount = hosts.length - onlineCount;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
      <div className="field-row" style={{ gap: 6, flexShrink: 0 }}>
        {hosts.length > 0 ? (
          <span
            className={`status-inline ${offlineCount > 0 ? 'error' : 'ok'}`}
            style={{ padding: '3px 8px' }}
          >
            {offlineCount > 0 ? <XCircle size={13} /> : <CheckCircle2 size={13} />}
            <span>
              {onlineCount}/{hosts.length} online
            </span>
          </span>
        ) : (
          <span className="pill">
            <Server size={11} /> Polling {config.hosts.length} host(s)...
          </span>
        )}

        <button
          type="button"
          className="btn btn-icon btn-ghost"
          onClick={() => void pollAll()}
          disabled={loading}
          title="Poll all servers now"
          aria-label="Refresh servers"
        >
          <RefreshCw size={13} />
        </button>
      </div>

      <div className="item-list" style={{ gap: 8, flex: 1, minHeight: 0, overflowY: 'auto' }}>
        {hosts.map((host) => {
          const isOpen = Boolean(expandedGuests[host.id]);
          return (
            <div
              key={host.id}
              className="item-card"
              style={{
                borderLeft: `3px solid ${host.online ? 'var(--success)' : 'var(--danger)'}`,
                padding: '9px 11px',
                display: 'flex',
                flexDirection: 'column',
                gap: 7,
              }}
            >
              {/* Host header */}
              <div className="field-row" style={{ gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <Server
                    size={13}
                    style={{ color: host.online ? 'var(--accent)' : 'var(--danger)', flexShrink: 0 }}
                  />
                  <strong
                    style={{
                      fontSize: '0.86rem',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {host.name}
                  </strong>
                  <span className="pill" style={{ padding: '1px 6px', fontSize: '0.67rem' }}>
                    {PROTOCOL_LABELS[host.protocol]}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.71rem', color: 'var(--text-muted)', flexShrink: 0 }}>
                  {host.tempC !== undefined ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                      <Thermometer size={11} /> {host.tempC}°C
                    </span>
                  ) : null}
                  {host.uptimeSeconds ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      <Clock size={10} /> {formatUptime(host.uptimeSeconds)}
                    </span>
                  ) : null}
                  <span style={{ color: host.online ? '#6ee7b7' : '#fda4af', fontWeight: 600 }}>
                    {host.online ? `${host.latencyMs}ms` : 'Offline'}
                  </span>
                </div>
              </div>

              {!host.online ? (
                <div className="status-inline error" style={{ fontSize: '0.74rem', padding: '4px 7px' }}>
                  <AlertCircle size={12} />
                  <span>{host.error || 'Unreachable'}</span>
                </div>
              ) : (
                <>
                  {/* Resource Bars */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(95px, 1fr))',
                      gap: 8,
                    }}
                  >
                    {host.cpuPercent !== undefined ? (
                      <div>
                        <div className="field-row" style={{ fontSize: '0.72rem', marginBottom: 3 }}>
                          <span style={{ color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            <Cpu size={11} /> CPU
                          </span>
                          <strong>{host.cpuPercent}%</strong>
                        </div>
                        <div style={{ height: 5, borderRadius: 999, background: 'rgba(var(--surface-2-rgb), 0.9)', overflow: 'hidden' }}>
                          <div style={{ width: `${host.cpuPercent}%`, height: '100%', background: barColor(host.cpuPercent) }} />
                        </div>
                      </div>
                    ) : null}

                    {host.memPercent !== undefined ? (
                      <div>
                        <div className="field-row" style={{ fontSize: '0.72rem', marginBottom: 3 }}>
                          <span style={{ color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            <MemoryStick size={11} /> RAM
                          </span>
                          <strong>
                            {host.memUsedGb !== undefined && host.memTotalGb !== undefined
                              ? `${host.memUsedGb}/${host.memTotalGb}G`
                              : `${host.memPercent}%`}
                          </strong>
                        </div>
                        <div style={{ height: 5, borderRadius: 999, background: 'rgba(var(--surface-2-rgb), 0.9)', overflow: 'hidden' }}>
                          <div style={{ width: `${host.memPercent}%`, height: '100%', background: barColor(host.memPercent) }} />
                        </div>
                      </div>
                    ) : null}

                    {host.diskPercent !== undefined ? (
                      <div>
                        <div className="field-row" style={{ fontSize: '0.72rem', marginBottom: 3 }}>
                          <span style={{ color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            <HardDrive size={11} /> Disk
                          </span>
                          <strong>{host.diskPercent}%</strong>
                        </div>
                        <div style={{ height: 5, borderRadius: 999, background: 'rgba(var(--surface-2-rgb), 0.9)', overflow: 'hidden' }}>
                          <div style={{ width: `${host.diskPercent}%`, height: '100%', background: barColor(host.diskPercent) }} />
                        </div>
                      </div>
                    ) : null}
                  </div>

                  {/* Proxmox VM / LXC Summary & Expandable Guest List */}
                  {host.proxmox ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div className="field-row" style={{ fontSize: '0.73rem' }}>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <span className="pill" style={{ padding: '1px 7px', fontSize: '0.7rem' }}>
                            <Box size={10} style={{ color: 'var(--accent)' }} />
                            VMs: {host.proxmox.vmsRunning}/{host.proxmox.vmsTotal}
                          </span>
                          <span className="pill" style={{ padding: '1px 7px', fontSize: '0.7rem' }}>
                            LXCs: {host.proxmox.lxcRunning}/{host.proxmox.lxcTotal}
                          </span>
                        </div>

                        {config.showProxmoxGuests !== false && host.proxmox.guests.length > 0 ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            style={{ padding: '2px 6px', fontSize: '0.71rem' }}
                            onClick={() =>
                              setExpandedGuests((prev) => ({ ...prev, [host.id]: !isOpen }))
                            }
                          >
                            {isOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                            {isOpen ? 'Hide' : 'Guests'}
                          </button>
                        ) : null}
                      </div>

                      {isOpen && host.proxmox.guests.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          {host.proxmox.guests.map((g) => (
                            <div
                              key={`${g.type}-${g.vmid}`}
                              className="field-row"
                              style={{
                                padding: '4px 7px',
                                borderRadius: 7,
                                background: 'rgba(var(--surface-2-rgb), 0.45)',
                                fontSize: '0.72rem',
                              }}
                            >
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                                <span
                                  style={{
                                    width: 6,
                                    height: 6,
                                    borderRadius: 999,
                                    background: g.status === 'running' ? '#10b981' : '#64748b',
                                    flexShrink: 0,
                                  }}
                                />
                                <strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {g.name}
                                </strong>
                                <span style={{ color: 'var(--text-muted)' }}>
                                  ({g.type.toUpperCase()} {g.vmid})
                                </span>
                              </span>
                              <span style={{ color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
                                {g.status === 'running' ? `CPU ${g.cpuPercent}% · RAM ${g.memPercent}%` : g.status}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const ServerMonitorWidgetSettings: React.FC<WidgetSettingsProps<ServerMonitorWidgetConfig>> = ({
  config,
  onUpdateConfig,
}) => {
  const [name, setName] = useState('');
  const [protocol, setProtocol] = useState<ServerProtocol>('proxmox');
  const [url, setUrl] = useState('');
  const [username, setUsername] = useState('');
  const [proxmoxNode, setProxmoxNode] = useState('');
  const [secretToken, setSecretToken] = useState('');
  const [allowSelfSigned, setAllowSelfSigned] = useState(true);
  const [showGuide, setShowGuide] = useState(false);

  const addHost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !url.trim()) return;
    const id = `srv-${Date.now()}`;
    const next: RemoteServerConfig = {
      id,
      name: name.trim(),
      protocol,
      url: url.trim(),
      username: protocol === 'glances' ? username.trim() || undefined : undefined,
      proxmoxNode: protocol === 'proxmox' ? proxmoxNode.trim() || undefined : undefined,
      allowSelfSigned,
    };
    if (secretToken.trim()) {
      await bridge.setSecret(`server:${id}`, secretToken.trim());
    }
    onUpdateConfig({ hosts: [...(config.hosts ?? []), next] });
    setName('');
    setUrl('');
    setUsername('');
    setProxmoxNode('');
    setSecretToken('');
  };

  const removeHost = async (id: string) => {
    await bridge.setSecret(`server:${id}`, '').catch(() => {});
    onUpdateConfig({ hosts: (config.hosts ?? []).filter((h) => h.id !== id) });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="field-row">
          <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>Add Remote Server or Network PC</div>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => setShowGuide((v) => !v)}
          >
            <HelpCircle size={13} /> Setup Guide
          </button>
        </div>

        {showGuide ? (
          <div
            style={{
              fontSize: '0.77rem',
              color: 'var(--text-secondary)',
              lineHeight: 1.55,
              padding: '10px 12px',
              borderRadius: 10,
              background: 'var(--accent-soft)',
              border: '1px solid color-mix(in oklab, var(--accent) 40%, transparent)',
            }}
          >
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              <li>
                <strong>Proxmox VE:</strong> In Proxmox Datacenter → Permissions → API Tokens,
                create a read-only token (with <code>PVEAuditor</code> role on <code>/</code>). Use
                URL <code>https://192.168.x.x:8006</code> and paste token as{' '}
                <code>user@pam!tokenname=uuid-secret</code>. Leave "Allow self-signed HTTPS" checked.
              </li>
              <li>
                <strong>Lifeboard Mini-Agent (Windows/Linux/Pi):</strong> Copy{' '}
                <code>agent/lifeboard-agent.mjs</code> from the Lifeboard repo onto any PC with Node
                and run: <code>node lifeboard-agent.mjs --port 9180 --token mysecret</code>, then
                point Lifeboard at <code>http://pc-ip:9180</code>.
              </li>
              <li>
                <strong>Glances:</strong> Run <code>glances -w</code> (port <code>61208</code>) on
                Linux/Windows/Docker and point Lifeboard at <code>http://host:61208</code>.
              </li>
              <li>
                <strong>Netdata:</strong> Point Lifeboard at <code>http://host:19999</code>.
              </li>
            </ul>
          </div>
        ) : null}

        <form onSubmit={addHost} style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <input
              className="input"
              placeholder="Machine Name (e.g. Proxmox Main, NAS, Gaming PC)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <select
              className="select"
              value={protocol}
              onChange={(e) => {
                const p = e.target.value as ServerProtocol;
                setProtocol(p);
                setAllowSelfSigned(p === 'proxmox');
              }}
            >
              <option value="proxmox">Proxmox VE (Nodes, VMs &amp; LXCs)</option>
              <option value="lifeboard-agent">Lifeboard Mini-Agent (Windows/Linux)</option>
              <option value="glances">Glances API (Linux/Windows/Docker)</option>
              <option value="netdata">Netdata API (Linux)</option>
            </select>
          </div>

          <input
            className="input"
            placeholder={
              protocol === 'proxmox'
                ? 'https://192.168.1.10:8006'
                : protocol === 'lifeboard-agent'
                  ? 'http://192.168.1.25:9180'
                  : protocol === 'glances'
                    ? 'http://192.168.1.30:61208'
                    : 'http://192.168.1.30:19999'
            }
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            required
          />

          {protocol === 'proxmox' ? (
            <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 0.8fr', gap: 8 }}>
              <input
                type="password"
                className="input"
                placeholder="PVE API Token: user@pam!tokenid=secret (OS-encrypted)"
                value={secretToken}
                onChange={(e) => setSecretToken(e.target.value)}
              />
              <input
                className="input"
                placeholder="Node name (optional, auto-detects)"
                value={proxmoxNode}
                onChange={(e) => setProxmoxNode(e.target.value)}
              />
            </div>
          ) : protocol === 'glances' ? (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <input
                className="input"
                placeholder="Username (optional)"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
              <input
                type="password"
                className="input"
                placeholder="Password (optional, OS-encrypted)"
                value={secretToken}
                onChange={(e) => setSecretToken(e.target.value)}
              />
            </div>
          ) : (
            <input
              type="password"
              className="input"
              placeholder="Bearer Token (optional, OS-encrypted)"
              value={secretToken}
              onChange={(e) => setSecretToken(e.target.value)}
            />
          )}

          <div className="field-row">
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={allowSelfSigned}
                onChange={(e) => setAllowSelfSigned(e.target.checked)}
              />
              <span>Allow self-signed HTTPS certificate (recommended for Proxmox)</span>
            </label>
            <button type="submit" className="btn btn-primary btn-sm">
              <Plus size={14} /> Add Host
            </button>
          </div>
        </form>
      </div>

      {/* Configured Hosts List */}
      <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>
          Monitored Hosts ({(config.hosts ?? []).length})
        </div>
        {(config.hosts ?? []).map((h) => (
          <div key={h.id} className="field-row" style={{ padding: '4px 6px' }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>
                {h.name}{' '}
                <span className="pill" style={{ fontSize: '0.68rem', padding: '1px 6px' }}>
                  {PROTOCOL_LABELS[h.protocol]}
                </span>
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                {h.url}
                {h.proxmoxNode ? ` · node: ${h.proxmoxNode}` : ''}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-icon btn-ghost"
              style={{ color: 'var(--danger)' }}
              onClick={() => void removeHost(h.id)}
              aria-label={`Remove ${h.name}`}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <label className="field-label">
          Poll Interval (seconds)
          <input
            type="number"
            min={5}
            max={300}
            className="input"
            value={config.refreshSeconds || 15}
            onChange={(e) => onUpdateConfig({ refreshSeconds: Number(e.target.value) || 15 })}
          />
        </label>
        <label className="field-row item-card">
          <span>Show Proxmox VM/LXC Guest List</span>
          <input
            type="checkbox"
            checked={config.showProxmoxGuests !== false}
            onChange={(e) => onUpdateConfig({ showProxmoxGuests: e.target.checked })}
          />
        </label>
      </div>
    </div>
  );
};
