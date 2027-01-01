import { execFile } from 'node:child_process';
import {
  arch,
  cpus,
  freemem,
  hostname,
  networkInterfaces,
  platform,
  release,
  totalmem,
  uptime,
} from 'node:os';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface DiskUsageInfo {
  mount: string;
  usedGb: number;
  totalGb: number;
  percent: number;
}

export interface SystemMetricsSnapshot {
  sampledAt: string;
  hostname: string;
  platform: string;
  osRelease: string;
  arch: string;
  cpuModel: string;
  cpuCores: number;
  cpuPercent: number;
  memUsedGb: number;
  memTotalGb: number;
  memPercent: number;
  uptimeSeconds: number;
  localIp: string;
  disks: DiskUsageInfo[];
}

interface CpuTotals {
  idle: number;
  total: number;
}

let prevCpu: CpuTotals | null = null;
let cachedDisks: DiskUsageInfo[] = [];
let lastDiskCheckMs = 0;

function readCpuTotals(): CpuTotals {
  const list = cpus();
  let idle = 0;
  let total = 0;
  for (const c of list) {
    idle += c.times.idle;
    total += c.times.user + c.times.nice + c.times.sys + c.times.idle + c.times.irq;
  }
  return { idle, total };
}

function getLocalIpv4(): string {
  const ifaces = networkInterfaces();
  for (const entries of Object.values(ifaces)) {
    for (const entry of entries ?? []) {
      if (entry.family === 'IPv4' && !entry.internal) {
        return entry.address;
      }
    }
  }
  return '127.0.0.1';
}

async function readDiskUsage(): Promise<DiskUsageInfo[]> {
  const now = Date.now();
  // Refresh disk capacity every 30s to keep polling ultra-lightweight
  if (cachedDisks.length > 0 && now - lastDiskCheckMs < 30000) {
    return cachedDisks;
  }
  lastDiskCheckMs = now;

  try {
    if (process.platform === 'win32') {
      const { stdout } = await execFileAsync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          'Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | Select-Object DeviceID,Size,FreeSpace | ConvertTo-Json -Compress',
        ],
        { timeout: 4000, windowsHide: true }
      );
      const trimmed = stdout.trim();
      if (!trimmed) return cachedDisks;
      const parsed = JSON.parse(trimmed) as
        | { DeviceID: string; Size: number; FreeSpace: number }
        | Array<{ DeviceID: string; Size: number; FreeSpace: number }>;
      const list = Array.isArray(parsed) ? parsed : [parsed];
      cachedDisks = list
        .filter((d) => d && d.Size > 0)
        .slice(0, 4)
        .map((d) => {
          const totalGb = d.Size / 1073741824;
          const usedGb = (d.Size - d.FreeSpace) / 1073741824;
          return {
            mount: d.DeviceID,
            usedGb: Number(usedGb.toFixed(1)),
            totalGb: Number(totalGb.toFixed(1)),
            percent: Math.round((usedGb / totalGb) * 100),
          };
        });
    } else {
      const { stdout } = await execFileAsync('df', ['-kP'], { timeout: 3000 });
      const lines = stdout.trim().split('\n').slice(1);
      const seen = new Set<string>();
      const out: DiskUsageInfo[] = [];
      for (const line of lines) {
        const parts = line.trim().split(/\s+/);
        if (parts.length < 6) continue;
        const fsName = parts[0];
        const totalKb = Number(parts[1]);
        const usedKb = Number(parts[2]);
        const mount = parts[5];
        if (!fsName.startsWith('/dev/') || !totalKb || seen.has(mount)) continue;
        seen.add(mount);
        const totalGb = totalKb / 1048576;
        const usedGb = usedKb / 1048576;
        out.push({
          mount,
          usedGb: Number(usedGb.toFixed(1)),
          totalGb: Number(totalGb.toFixed(1)),
          percent: Math.round((usedKb / totalKb) * 100),
        });
        if (out.length >= 4) break;
      }
      cachedDisks = out;
    }
  } catch {
    // Keep last cached disks on transient error
  }

  return cachedDisks;
}

export async function getSystemMetrics(): Promise<SystemMetricsSnapshot> {
  const cpuList = cpus();
  const current = readCpuTotals();
  let cpuPercent = 0;

  if (prevCpu) {
    const deltaTotal = current.total - prevCpu.total;
    const deltaIdle = current.idle - prevCpu.idle;
    if (deltaTotal > 0) {
      cpuPercent = Math.max(0, Math.min(100, Math.round(((deltaTotal - deltaIdle) / deltaTotal) * 100)));
    }
  }
  prevCpu = current;

  const totalMemBytes = totalmem();
  const freeMemBytes = freemem();
  const usedMemBytes = totalMemBytes - freeMemBytes;

  const disks = await readDiskUsage();

  return {
    sampledAt: new Date().toISOString(),
    hostname: hostname(),
    platform: platform(),
    osRelease: release(),
    arch: arch(),
    cpuModel: cpuList[0]?.model?.trim() || 'CPU',
    cpuCores: cpuList.length,
    cpuPercent,
    memUsedGb: Number((usedMemBytes / 1073741824).toFixed(1)),
    memTotalGb: Number((totalMemBytes / 1073741824).toFixed(1)),
    memPercent: Math.round((usedMemBytes / totalMemBytes) * 100),
    uptimeSeconds: Math.floor(uptime()),
    localIp: getLocalIpv4(),
    disks,
  };
}
