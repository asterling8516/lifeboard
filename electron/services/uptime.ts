export interface UptimeTargetConfig {
  id: string;
  name: string;
  url: string;
  expectedStatus?: number;
}

export interface UptimeCheckResult {
  id: string;
  name: string;
  url: string;
  status: 'up' | 'degraded' | 'down';
  httpStatus?: number;
  latencyMs: number;
  checkedAt: string;
  error?: string;
}

export interface UptimeBatchResponse {
  checkedAt: string;
  results: UptimeCheckResult[];
}

function normalizeTargetUrl(raw: string): string {
  const clean = raw.trim();
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) return clean;
  return `https://${clean}`;
}

async function checkSingleTarget(target: UptimeTargetConfig): Promise<UptimeCheckResult> {
  const url = normalizeTargetUrl(target.url);
  const start = Date.now();
  const checkedAt = new Date().toISOString();

  if (!url) {
    return {
      id: target.id,
      name: target.name,
      url: target.url,
      status: 'down',
      latencyMs: 0,
      checkedAt,
      error: 'Missing URL',
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'Lifeboard-Uptime/0.1' },
    });
    const latencyMs = Date.now() - start;
    const ok = target.expectedStatus
      ? res.status === target.expectedStatus
      : res.status >= 200 && res.status < 400;

    let status: 'up' | 'degraded' | 'down' = 'up';
    if (!ok) {
      status = res.status >= 500 ? 'down' : 'degraded';
    } else if (latencyMs > 2500) {
      status = 'degraded';
    }

    return {
      id: target.id,
      name: target.name,
      url,
      status,
      httpStatus: res.status,
      latencyMs,
      checkedAt,
      error: ok ? undefined : `HTTP ${res.status}`,
    };
  } catch (err) {
    const latencyMs = Date.now() - start;
    const msg =
      err instanceof Error
        ? err.name === 'AbortError'
          ? 'Timed out (>8s)'
          : err.message
        : String(err);
    return {
      id: target.id,
      name: target.name,
      url,
      status: 'down',
      latencyMs,
      checkedAt,
      error: msg,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function checkUptimeTargets(
  targets: UptimeTargetConfig[]
): Promise<UptimeBatchResponse> {
  const results = await Promise.all(targets.slice(0, 20).map(checkSingleTarget));
  return {
    checkedAt: new Date().toISOString(),
    results,
  };
}
