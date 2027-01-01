import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { getSecret } from './storage';

export type ServerProtocol = 'lifeboard-agent' | 'proxmox' | 'glances' | 'netdata';

export interface RemoteServerConfig {
  id: string;
  name: string;
  protocol: ServerProtocol;
  url: string;
  username?: string; // Glances Basic Auth username
  proxmoxNode?: string; // Optional Proxmox node name (auto-detected if blank)
  allowSelfSigned?: boolean; // Useful for Proxmox :8006 self-signed TLS certs
}

export interface ProxmoxGuestSummary {
  vmid: number;
  name: string;
  type: 'vm' | 'lxc';
  status: string;
  cpuPercent: number;
  memPercent: number;
}

export interface RemoteServerMetrics {
  id: string;
  name: string;
  protocol: ServerProtocol;
  url: string;
  online: boolean;
  latencyMs: number;
  checkedAt: string;
  hostname?: string;
  osInfo?: string;
  uptimeSeconds?: number;
  cpuPercent?: number;
  cpuCores?: number;
  memUsedGb?: number;
  memTotalGb?: number;
  memPercent?: number;
  diskUsedGb?: number;
  diskTotalGb?: number;
  diskPercent?: number;
  tempC?: number;
  proxmox?: {
    nodeName: string;
    vmsRunning: number;
    vmsTotal: number;
    lxcRunning: number;
    lxcTotal: number;
    guests: ProxmoxGuestSummary[];
  };
  error?: string;
}

export interface RemoteServersResponse {
  checkedAt: string;
  hosts: RemoteServerMetrics[];
}

function normalizeUrl(raw: string): string {
  const clean = raw.trim().replace(/\/+$/, '');
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) return clean;
  return `http://${clean}`;
}

// Built-in Node HTTP/HTTPS JSON client with per-request self-signed TLS opt-in (for Proxmox :8006)
function requestJson<T>(
  rawUrl: string,
  opts: {
    headers?: Record<string, string>;
    allowSelfSigned?: boolean;
    timeoutMs?: number;
  } = {}
): Promise<T> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(rawUrl);
    const isHttps = parsed.protocol === 'https:';
    const fn = isHttps ? httpsRequest : httpRequest;

    const req = fn(
      parsed,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Lifeboard-Monitor/0.1',
          ...(opts.headers ?? {}),
        },
        timeout: opts.timeoutMs ?? 6000,
        ...(isHttps ? { rejectUnauthorized: !opts.allowSelfSigned } : {}),
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf-8');
          const status = res.statusCode ?? 0;
          if (status < 200 || status >= 300) {
            reject(new Error(`HTTP ${status}${res.statusMessage ? ` ${res.statusMessage}` : ''}`));
            return;
          }
          try {
            resolve(JSON.parse(text) as T);
          } catch {
            reject(new Error('Invalid JSON response from server'));
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('Request timed out'));
    });
    req.on('error', (err) => reject(err));
    req.end();
  });
}

async function pollLifeboardAgent(host: RemoteServerConfig, startMs: number): Promise<RemoteServerMetrics> {
  const base = normalizeUrl(host.url);
  const token = getSecret(`server:${host.id}`);
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  const endpoint = base.endsWith('/metrics') ? base : `${base}/metrics`;
  const data = await requestJson<{
    hostname?: string;
    platform?: string;
    arch?: string;
    cpuCores?: number;
    cpuPercent?: number;
    memUsedGb?: number;
    memTotalGb?: number;
    memPercent?: number;
    uptimeSeconds?: number;
    disks?: Array<{ mount: string; usedGb: number; totalGb: number; percent: number }>;
  }>(endpoint, { headers, allowSelfSigned: host.allowSelfSigned });

  const primaryDisk = data.disks?.[0];
  return {
    id: host.id,
    name: host.name,
    protocol: host.protocol,
    url: base,
    online: true,
    latencyMs: Date.now() - startMs,
    checkedAt: new Date().toISOString(),
    hostname: data.hostname,
    osInfo: [data.platform, data.arch].filter(Boolean).join(' '),
    uptimeSeconds: data.uptimeSeconds,
    cpuPercent: data.cpuPercent,
    cpuCores: data.cpuCores,
    memUsedGb: data.memUsedGb,
    memTotalGb: data.memTotalGb,
    memPercent: data.memPercent,
    diskUsedGb: primaryDisk?.usedGb,
    diskTotalGb: primaryDisk?.totalGb,
    diskPercent: primaryDisk?.percent,
  };
}

async function pollProxmox(host: RemoteServerConfig, startMs: number): Promise<RemoteServerMetrics> {
  const base = normalizeUrl(host.url);
  const rawToken = getSecret(`server:${host.id}`);
  if (!rawToken) {
    throw new Error('Proxmox API token missing (format: user@pam!tokenid=secret)');
  }
  const authHeader = rawToken.startsWith('PVEAPIToken=')
    ? rawToken
    : `PVEAPIToken=${rawToken}`;
  const headers = { Authorization: authHeader };
  const reqOpts = { headers, allowSelfSigned: host.allowSelfSigned !== false };

  // 1. Discover node if not explicitly configured
  let nodeName = (host.proxmoxNode ?? '').trim();
  const nodesRes = await requestJson<{
    data?: Array<{
      node: string;
      status?: string;
      cpu?: number;
      maxcpu?: number;
      mem?: number;
      maxmem?: number;
      disk?: number;
      maxdisk?: number;
      uptime?: number;
    }>;
  }>(`${base}/api2/json/nodes`, reqOpts);

  const nodes = nodesRes.data ?? [];
  const chosenNode = nodeName
    ? nodes.find((n) => n.node.toLowerCase() === nodeName.toLowerCase()) ?? nodes[0]
    : nodes.find((n) => n.status === 'online') ?? nodes[0];

  if (!chosenNode) {
    throw new Error('No Proxmox nodes returned by API');
  }
  nodeName = chosenNode.node;

  // 2. Fetch detailed node status + QEMU VMs + LXC containers in parallel
  const [statusRes, qemuRes, lxcRes] = await Promise.all([
    requestJson<{
      data?: {
        cpu?: number;
        cpuinfo?: { cpus?: number };
        memory?: { used?: number; total?: number };
        rootfs?: { used?: number; total?: number };
        uptime?: number;
        pveversion?: string;
      };
    }>(`${base}/api2/json/nodes/${encodeURIComponent(nodeName)}/status`, reqOpts).catch(() => ({
      data: undefined,
    })),
    requestJson<{
      data?: Array<{
        vmid: number;
        name?: string;
        status?: string;
        cpu?: number;
        mem?: number;
        maxmem?: number;
      }>;
    }>(`${base}/api2/json/nodes/${encodeURIComponent(nodeName)}/qemu`, reqOpts).catch(() => ({
      data: [],
    })),
    requestJson<{
      data?: Array<{
        vmid: number;
        name?: string;
        status?: string;
        cpu?: number;
        mem?: number;
        maxmem?: number;
      }>;
    }>(`${base}/api2/json/nodes/${encodeURIComponent(nodeName)}/lxc`, reqOpts).catch(() => ({
      data: [],
    })),
  ]);

  const st = statusRes.data;
  const cpuFrac = st?.cpu ?? chosenNode.cpu ?? 0;
  const memUsed = st?.memory?.used ?? chosenNode.mem ?? 0;
  const memTotal = st?.memory?.total ?? chosenNode.maxmem ?? 0;
  const diskUsed = st?.rootfs?.used ?? chosenNode.disk ?? 0;
  const diskTotal = st?.rootfs?.total ?? chosenNode.maxdisk ?? 0;

  const vms = qemuRes.data ?? [];
  const lxcs = lxcRes.data ?? [];

  const guests: ProxmoxGuestSummary[] = [
    ...vms.map((v) => ({
      vmid: v.vmid,
      name: v.name || `VM ${v.vmid}`,
      type: 'vm' as const,
      status: v.status || 'unknown',
      cpuPercent: Math.round((v.cpu ?? 0) * 100),
      memPercent: v.maxmem ? Math.round(((v.mem ?? 0) / v.maxmem) * 100) : 0,
    })),
    ...lxcs.map((c) => ({
      vmid: c.vmid,
      name: c.name || `CT ${c.vmid}`,
      type: 'lxc' as const,
      status: c.status || 'unknown',
      cpuPercent: Math.round((c.cpu ?? 0) * 100),
      memPercent: c.maxmem ? Math.round(((c.mem ?? 0) / c.maxmem) * 100) : 0,
    })),
  ].sort((a, b) => {
    if (a.status === 'running' && b.status !== 'running') return -1;
    if (a.status !== 'running' && b.status === 'running') return 1;
    return a.vmid - b.vmid;
  });

  return {
    id: host.id,
    name: host.name,
    protocol: host.protocol,
    url: base,
    online: true,
    latencyMs: Date.now() - startMs,
    checkedAt: new Date().toISOString(),
    hostname: nodeName,
    osInfo: st?.pveversion ? st.pveversion.split('/').slice(0, 2).join(' ') : 'Proxmox VE',
    uptimeSeconds: st?.uptime ?? chosenNode.uptime,
    cpuPercent: Math.round(cpuFrac * 100),
    cpuCores: st?.cpuinfo?.cpus ?? chosenNode.maxcpu,
    memUsedGb: Number((memUsed / 1073741824).toFixed(1)),
    memTotalGb: Number((memTotal / 1073741824).toFixed(1)),
    memPercent: memTotal > 0 ? Math.round((memUsed / memTotal) * 100) : 0,
    diskUsedGb: Number((diskUsed / 1073741824).toFixed(1)),
    diskTotalGb: Number((diskTotal / 1073741824).toFixed(1)),
    diskPercent: diskTotal > 0 ? Math.round((diskUsed / diskTotal) * 100) : 0,
    proxmox: {
      nodeName,
      vmsRunning: vms.filter((v) => v.status === 'running').length,
      vmsTotal: vms.length,
      lxcRunning: lxcs.filter((c) => c.status === 'running').length,
      lxcTotal: lxcs.length,
      guests,
    },
  };
}

async function pollGlances(host: RemoteServerConfig, startMs: number): Promise<RemoteServerMetrics> {
  const base = normalizeUrl(host.url);
  const password = getSecret(`server:${host.id}`);
  const headers: Record<string, string> = {};
  if (host.username || password) {
    headers.Authorization =
      'Basic ' + Buffer.from(`${host.username ?? ''}:${password}`).toString('base64');
  }
  const reqOpts = { headers, allowSelfSigned: host.allowSelfSigned };

  // Auto-detect Glances API v4 vs v3
  let apiPrefix = `${base}/api/4`;
  let quicklook: { cpu?: number; mem?: number; cpu_name?: string } | null = null;
  try {
    quicklook = await requestJson(`${apiPrefix}/quicklook`, reqOpts);
  } catch {
    apiPrefix = `${base}/api/3`;
    quicklook = await requestJson(`${apiPrefix}/quicklook`, reqOpts);
  }

  const [mem, fsList, system, sensors] = await Promise.all([
    requestJson<{ used?: number; total?: number; percent?: number }>(`${apiPrefix}/mem`, reqOpts).catch(
      () => null
    ),
    requestJson<Array<{ mnt_point?: string; used?: number; size?: number; percent?: number }>>(
      `${apiPrefix}/fs`,
      reqOpts
    ).catch(() => []),
    requestJson<{ hostname?: string; os_name?: string; linux_distro?: string }>(
      `${apiPrefix}/system`,
      reqOpts
    ).catch(() => null),
    requestJson<Array<{ label?: string; value?: number; type?: string }>>(
      `${apiPrefix}/sensors`,
      reqOpts
    ).catch(() => []),
  ]);

  const rootDisk =
    fsList.find((f) => f.mnt_point === '/' || f.mnt_point === 'C:\\') ?? fsList[0];
  const cpuSensor = sensors.find(
    (s) =>
      s.type === 'temperature_core' &&
      typeof s.value === 'number' &&
      s.value > 0 &&
      s.value < 130
  );

  return {
    id: host.id,
    name: host.name,
    protocol: host.protocol,
    url: base,
    online: true,
    latencyMs: Date.now() - startMs,
    checkedAt: new Date().toISOString(),
    hostname: system?.hostname,
    osInfo: system?.linux_distro || system?.os_name || 'Glances',
    cpuPercent: Math.round(quicklook?.cpu ?? 0),
    memUsedGb: mem?.used ? Number((mem.used / 1073741824).toFixed(1)) : undefined,
    memTotalGb: mem?.total ? Number((mem.total / 1073741824).toFixed(1)) : undefined,
    memPercent: Math.round(mem?.percent ?? quicklook?.mem ?? 0),
    diskUsedGb: rootDisk?.used ? Number((rootDisk.used / 1073741824).toFixed(1)) : undefined,
    diskTotalGb: rootDisk?.size ? Number((rootDisk.size / 1073741824).toFixed(1)) : undefined,
    diskPercent: rootDisk?.percent !== undefined ? Math.round(rootDisk.percent) : undefined,
    tempC: cpuSensor?.value ? Math.round(cpuSensor.value) : undefined,
  };
}

async function pollNetdata(host: RemoteServerConfig, startMs: number): Promise<RemoteServerMetrics> {
  const base = normalizeUrl(host.url);
  const token = getSecret(`server:${host.id}`);
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const reqOpts = { headers, allowSelfSigned: host.allowSelfSigned };

  const [info, cpuData, ramData] = await Promise.all([
    requestJson<{
      mirrored_hosts?: string[];
      os_name?: string;
      cores_total?: string | number;
      ram_total?: string | number;
    }>(`${base}/api/v1/info`, reqOpts),
    requestJson<{ labels?: string[]; data?: number[][] }>(
      `${base}/api/v1/data?chart=system.cpu&after=-5&points=1&format=json`,
      reqOpts
    ).catch(() => null),
    requestJson<{ labels?: string[]; data?: number[][] }>(
      `${base}/api/v1/data?chart=system.ram&after=-5&points=1&format=json`,
      reqOpts
    ).catch(() => null),
  ]);

  let cpuPercent = 0;
  if (cpuData?.data?.[0]) {
    const row = cpuData.data[0].slice(1);
    cpuPercent = Math.max(0, Math.min(100, Math.round(row.reduce((a, b) => a + (b || 0), 0))));
  }

  let memUsedGb: number | undefined;
  let memTotalGb: number | undefined;
  let memPercent: number | undefined;
  if (ramData?.labels && ramData.data?.[0]) {
    const row = ramData.data[0];
    const usedIdx = ramData.labels.indexOf('used');
    const totalMiB = row.slice(1).reduce((a, b) => a + (b || 0), 0);
    const usedMiB = usedIdx > 0 ? row[usedIdx] || 0 : 0;
    if (totalMiB > 0) {
      memUsedGb = Number((usedMiB / 1024).toFixed(1));
      memTotalGb = Number((totalMiB / 1024).toFixed(1));
      memPercent = Math.round((usedMiB / totalMiB) * 100);
    }
  }

  return {
    id: host.id,
    name: host.name,
    protocol: host.protocol,
    url: base,
    online: true,
    latencyMs: Date.now() - startMs,
    checkedAt: new Date().toISOString(),
    hostname: info.mirrored_hosts?.[0] || host.name,
    osInfo: info.os_name || 'Netdata',
    cpuCores: info.cores_total ? Number(info.cores_total) : undefined,
    cpuPercent,
    memUsedGb,
    memTotalGb,
    memPercent,
  };
}

export async function pollRemoteServers(
  hosts: RemoteServerConfig[]
): Promise<RemoteServersResponse> {
  const results = await Promise.all(
    hosts.slice(0, 12).map(async (host): Promise<RemoteServerMetrics> => {
      const startMs = Date.now();
      try {
        if (host.protocol === 'proxmox') return await pollProxmox(host, startMs);
        if (host.protocol === 'glances') return await pollGlances(host, startMs);
        if (host.protocol === 'netdata') return await pollNetdata(host, startMs);
        return await pollLifeboardAgent(host, startMs);
      } catch (err) {
        return {
          id: host.id,
          name: host.name,
          protocol: host.protocol,
          url: host.url,
          online: false,
          latencyMs: Date.now() - startMs,
          checkedAt: new Date().toISOString(),
          error: err instanceof Error ? err.message : String(err),
        };
      }
    })
  );

  return {
    checkedAt: new Date().toISOString(),
    hosts: results,
  };
}
