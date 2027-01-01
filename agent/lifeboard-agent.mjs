#!/usr/bin/env node
/**
 * Lifeboard Mini-Agent (zero dependencies — works on Windows, Linux, Raspberry Pi)
 *
 * Usage:
 *   node lifeboard-agent.mjs --port 9180 --token my-secret-token
 *
 * Or via environment variables:
 *   LIFEBOARD_AGENT_PORT=9180 LIFEBOARD_AGENT_TOKEN=my-secret-token node lifeboard-agent.mjs
 */
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { arch, cpus, freemem, hostname, platform, release, totalmem, uptime } from 'node:os';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

function getArg(flag, fallback) {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && process.argv[idx + 1]) return process.argv[idx + 1];
  return fallback;
}

const PORT = Number(getArg('--port', process.env.LIFEBOARD_AGENT_PORT || '9180')) || 9180;
const HOST = getArg('--host', process.env.LIFEBOARD_AGENT_HOST || '0.0.0.0');
const TOKEN = (getArg('--token', process.env.LIFEBOARD_AGENT_TOKEN || '') || '').trim();

let prevCpu = null;
let cachedDisks = [];
let lastDiskCheck = 0;

function readCpuTotals() {
  let idle = 0;
  let total = 0;
  for (const c of cpus()) {
    idle += c.times.idle;
    total += c.times.user + c.times.nice + c.times.sys + c.times.idle + c.times.irq;
  }
  return { idle, total };
}

// Seed CPU baseline immediately and sample periodically so first poll is accurate
prevCpu = readCpuTotals();
let latestCpuPercent = 0;
setInterval(() => {
  const cur = readCpuTotals();
  const dt = cur.total - prevCpu.total;
  const di = cur.idle - prevCpu.idle;
  if (dt > 0) {
    latestCpuPercent = Math.max(0, Math.min(100, Math.round(((dt - di) / dt) * 100)));
  }
  prevCpu = cur;
}, 2000);

async function readDisks() {
  const now = Date.now();
  if (cachedDisks.length > 0 && now - lastDiskCheck < 30000) return cachedDisks;
  lastDiskCheck = now;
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
      if (stdout.trim()) {
        const parsed = JSON.parse(stdout.trim());
        const arr = Array.isArray(parsed) ? parsed : [parsed];
        cachedDisks = arr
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
      }
    } else {
      const { stdout } = await execFileAsync('df', ['-kP'], { timeout: 3000 });
      const lines = stdout.trim().split('\n').slice(1);
      const out = [];
      const seen = new Set();
      for (const line of lines) {
        const parts = line.trim().split(/\s+/);
        if (parts.length < 6) continue;
        const fsName = parts[0];
        const totalKb = Number(parts[1]);
        const usedKb = Number(parts[2]);
        const mount = parts[5];
        if (!fsName.startsWith('/dev/') || !totalKb || seen.has(mount)) continue;
        seen.add(mount);
        out.push({
          mount,
          usedGb: Number((usedKb / 1048576).toFixed(1)),
          totalGb: Number((totalKb / 1048576).toFixed(1)),
          percent: Math.round((usedKb / totalKb) * 100),
        });
        if (out.length >= 4) break;
      }
      cachedDisks = out;
    }
  } catch {
    // keep cached disks
  }
  return cachedDisks;
}

const server = createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (TOKEN) {
    const auth = req.headers.authorization || '';
    if (auth !== `Bearer ${TOKEN}`) {
      res.statusCode = 401;
      res.end(JSON.stringify({ error: 'Unauthorized' }));
      return;
    }
  }

  if (req.url === '/health') {
    res.end(JSON.stringify({ ok: true, hostname: hostname() }));
    return;
  }

  if (req.url === '/metrics' || req.url === '/') {
    const totalMemBytes = totalmem();
    const usedMemBytes = totalMemBytes - freemem();
    const cpuList = cpus();
    const disks = await readDisks();

    res.end(
      JSON.stringify({
        sampledAt: new Date().toISOString(),
        hostname: hostname(),
        platform: platform(),
        osRelease: release(),
        arch: arch(),
        cpuModel: cpuList[0]?.model?.trim() || 'CPU',
        cpuCores: cpuList.length,
        cpuPercent: latestCpuPercent,
        memUsedGb: Number((usedMemBytes / 1073741824).toFixed(1)),
        memTotalGb: Number((totalMemBytes / 1073741824).toFixed(1)),
        memPercent: Math.round((usedMemBytes / totalMemBytes) * 100),
        uptimeSeconds: Math.floor(uptime()),
        disks,
      })
    );
    return;
  }

  res.statusCode = 404;
  res.end(JSON.stringify({ error: 'Not found' }));
});

server.listen(PORT, HOST, () => {
  console.log(
    `Lifeboard Mini-Agent listening on http://${HOST}:${PORT}/metrics (${TOKEN ? 'Bearer auth enabled' : 'no auth token'})`
  );
});
