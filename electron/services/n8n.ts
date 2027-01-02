import * as http from 'node:http';
import * as https from 'node:https';
import { getSecret } from './storage';

export interface N8nExecutionItem {
  id: string;
  workflowId: string;
  workflowName: string;
  status: string; // 'success' | 'error' | 'waiting' | 'running' | 'canceled' | 'unknown'
  mode: string;
  startedAt: string;
  stoppedAt?: string;
  durationMs?: number;
  webUrl: string;
}

export interface N8nWorkflowItem {
  id: string;
  name: string;
  active: boolean;
  isArchived?: boolean;
  nodeCount: number;
  updatedAt: string;
  webUrl: string;
}

export interface N8nDashboardResponse {
  fetchedAt: string;
  serverUrl: string;
  missingUrl?: boolean;
  missingApiKey?: boolean;
  executions: N8nExecutionItem[];
  workflows: N8nWorkflowItem[];
  summary: {
    activeWorkflows: number;
    totalWorkflows: number;
    recentSuccess: number;
    recentErrors: number;
    recentRunning: number;
  };
}

function normalizeBaseUrl(raw: string): string {
  let clean = raw.trim();
  if (!clean) return '';
  if (!/^https?:\/\//i.test(clean)) {
    clean = `http://${clean}`;
  }
  return clean.replace(/\/+$/, '').replace(/\/api\/v1$/i, '');
}

async function n8nRequest(
  urlStr: string,
  options: {
    method?: string;
    headers: Record<string, string>;
    allowSelfSigned?: boolean;
  }
): Promise<{ ok: boolean; status: number; text: string }> {
  if (!options.allowSelfSigned) {
    const res = await fetch(urlStr, {
      method: options.method ?? 'GET',
      headers: options.headers,
    });
    const text = await res.text();
    return { ok: res.ok, status: res.status, text };
  }

  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request(
      {
        protocol: u.protocol,
        hostname: u.hostname,
        port: u.port || (u.protocol === 'https:' ? 443 : 80),
        path: `${u.pathname}${u.search}`,
        method: options.method ?? 'GET',
        headers: options.headers,
        timeout: 12000,
        ...(u.protocol === 'https:' ? { rejectUnauthorized: false } : {}),
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          const status = res.statusCode ?? 0;
          resolve({
            ok: status >= 200 && status < 300,
            status,
            text: Buffer.concat(chunks).toString('utf-8'),
          });
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('n8n request timed out'));
    });
    req.on('error', reject);
    req.end();
  });
}

export async function fetchN8nDashboard(params: {
  serverUrl: string;
  limit?: number;
  statusFilter?: string;
  allowSelfSigned?: boolean;
}): Promise<N8nDashboardResponse> {
  const baseUrl = normalizeBaseUrl(params.serverUrl || '');
  const limit = Math.max(5, Math.min(50, params.limit ?? 20));

  if (!baseUrl) {
    return {
      fetchedAt: new Date().toISOString(),
      serverUrl: '',
      missingUrl: true,
      executions: [],
      workflows: [],
      summary: { activeWorkflows: 0, totalWorkflows: 0, recentSuccess: 0, recentErrors: 0, recentRunning: 0 },
    };
  }

  const apiKey = getSecret('n8nApiKey');
  if (!apiKey) {
    return {
      fetchedAt: new Date().toISOString(),
      serverUrl: baseUrl,
      missingApiKey: true,
      executions: [],
      workflows: [],
      summary: { activeWorkflows: 0, totalWorkflows: 0, recentSuccess: 0, recentErrors: 0, recentRunning: 0 },
    };
  }

  const headers = {
    'X-N8N-API-KEY': apiKey,
    Accept: 'application/json',
    'User-Agent': 'Lifeboard/0.1',
  };

  // Fetch workflows & executions in parallel
  const execUrl = new URL(`${baseUrl}/api/v1/executions`);
  execUrl.searchParams.set('limit', String(limit));
  if (params.statusFilter && params.statusFilter !== 'all') {
    execUrl.searchParams.set('status', params.statusFilter);
  }

  const [wfRes, exRes] = await Promise.all([
    n8nRequest(`${baseUrl}/api/v1/workflows?limit=100`, {
      headers,
      allowSelfSigned: params.allowSelfSigned,
    }),
    n8nRequest(execUrl.toString(), {
      headers,
      allowSelfSigned: params.allowSelfSigned,
    }),
  ]);

  if (!wfRes.ok) {
    throw new Error(`n8n workflows API returned HTTP ${wfRes.status}`);
  }
  if (!exRes.ok) {
    throw new Error(`n8n executions API returned HTTP ${exRes.status}`);
  }

  const wfJson = JSON.parse(wfRes.text || '{}') as {
    data?: Array<{
      id: string;
      name: string;
      active?: boolean;
      isArchived?: boolean;
      nodes?: unknown[];
      updatedAt?: string;
    }>;
  };
  const exJson = JSON.parse(exRes.text || '{}') as {
    data?: Array<{
      id: string;
      workflowId?: string;
      status?: string;
      finished?: boolean;
      mode?: string;
      startedAt?: string;
      stoppedAt?: string;
      workflowData?: { name?: string };
    }>;
  };

  const wfMap = new Map<string, string>();
  const workflows: N8nWorkflowItem[] = (wfJson.data ?? [])
    .filter((w) => !w.isArchived)
    .map((w) => {
      wfMap.set(String(w.id), w.name);
      return {
        id: String(w.id),
        name: w.name,
        active: Boolean(w.active),
        isArchived: w.isArchived,
        nodeCount: Array.isArray(w.nodes) ? w.nodes.length : 0,
        updatedAt: w.updatedAt ?? '',
        webUrl: `${baseUrl}/workflow/${encodeURIComponent(String(w.id))}`,
      };
    });

  workflows.sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });

  const executions: N8nExecutionItem[] = (exJson.data ?? []).map((ex) => {
    const wfId = String(ex.workflowId ?? '');
    const wfName = ex.workflowData?.name || wfMap.get(wfId) || (wfId ? `Workflow #${wfId}` : 'Unknown Workflow');
    const status = (ex.status || (ex.finished ? 'success' : 'running')).toLowerCase();
    const startedMs = ex.startedAt ? new Date(ex.startedAt).getTime() : NaN;
    const stoppedMs = ex.stoppedAt ? new Date(ex.stoppedAt).getTime() : NaN;
    const durationMs =
      !Number.isNaN(startedMs) && !Number.isNaN(stoppedMs) && stoppedMs >= startedMs
        ? stoppedMs - startedMs
        : undefined;

    return {
      id: String(ex.id),
      workflowId: wfId,
      workflowName: wfName,
      status,
      mode: ex.mode || 'trigger',
      startedAt: ex.startedAt ?? new Date().toISOString(),
      stoppedAt: ex.stoppedAt,
      durationMs,
      webUrl: wfId
        ? `${baseUrl}/workflow/${encodeURIComponent(wfId)}/executions/${encodeURIComponent(String(ex.id))}`
        : `${baseUrl}/home/executions`,
    };
  });

  const recentSuccess = executions.filter((e) => e.status === 'success').length;
  const recentErrors = executions.filter((e) => e.status === 'error' || e.status === 'crashed').length;
  const recentRunning = executions.filter((e) => e.status === 'running' || e.status === 'waiting').length;

  return {
    fetchedAt: new Date().toISOString(),
    serverUrl: baseUrl,
    executions,
    workflows,
    summary: {
      activeWorkflows: workflows.filter((w) => w.active).length,
      totalWorkflows: workflows.length,
      recentSuccess,
      recentErrors,
      recentRunning,
    },
  };
}

export async function toggleN8nWorkflow(params: {
  serverUrl: string;
  workflowId: string;
  active: boolean;
  allowSelfSigned?: boolean;
}): Promise<{ ok: boolean; active: boolean }> {
  const baseUrl = normalizeBaseUrl(params.serverUrl || '');
  const apiKey = getSecret('n8nApiKey');
  if (!baseUrl || !apiKey) {
    throw new Error('n8n server URL and API key are required.');
  }

  const endpoint = params.active ? 'activate' : 'deactivate';
  const res = await n8nRequest(
    `${baseUrl}/api/v1/workflows/${encodeURIComponent(params.workflowId)}/${endpoint}`,
    {
      method: 'POST',
      headers: {
        'X-N8N-API-KEY': apiKey,
        Accept: 'application/json',
      },
      allowSelfSigned: params.allowSelfSigned,
    }
  );
  if (!res.ok) {
    throw new Error(`Failed to ${endpoint} workflow (HTTP ${res.status})`);
  }
  return { ok: true, active: params.active };
}
