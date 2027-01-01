import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CircleDot,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  GitFork,
  GitPullRequest,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Star,
  Tag,
  Trash2,
  UserSearch,
} from 'lucide-react';
import { bridge } from '../services/bridge';
import { useDashboardContextBus } from '../state/contextBus';
import type { GitHubTrackerResponse, GitHubWidgetConfig } from '../types/dashboard';
import type { WidgetComponentProps, WidgetSettingsProps } from './registry';

function timeAgo(iso: string): string {
  if (!iso) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

export const GitHubWidget: React.FC<WidgetComponentProps<GitHubWidgetConfig>> = ({
  widget,
  config,
  onOpenSettings,
}) => {
  const [tab, setTab] = useState<GitHubWidgetConfig['defaultTab']>(config.defaultTab || 'repos');
  const [data, setData] = useState<GitHubTrackerResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { publishSnapshot, removeSnapshot } = useDashboardContextBus();

  const loadGitHub = useCallback(async () => {
    if (config.repos.length === 0 && !config.username.trim()) {
      setData(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await bridge.fetchGitHubTracker({
        repos: config.repos,
        username: config.username,
        includeCommits: true,
        includePrs: true,
        includeIssues: true,
      });
      setData(res);

      const repoLines = res.repos.map(
        (r) =>
          `- ${r.fullName}: ★${r.stars}, ${r.openIssues} open issues/PRs, lang=${r.language || 'n/a'}, last push ${timeAgo(r.pushedAt)}${r.latestRelease ? `, release ${r.latestRelease}` : ''}`
      );
      const prLines = res.pullRequests.slice(0, 8).map(
        (p) => `- [${p.repo} #${p.number}] ${p.title} by @${p.author}${p.draft ? ' (draft)' : ''}`
      );
      const commitLines = res.commits.slice(0, 8).map(
        (c) => `- [${c.repo} ${c.sha}] ${c.message} (${c.author}, ${timeAgo(c.date)})`
      );
      const issueLines = res.issues.slice(0, 8).map(
        (i) => `- [${i.repo} #${i.number}] ${i.title} by @${i.author}`
      );

      publishSnapshot({
        widgetId: widget.id,
        widgetType: 'github',
        title: widget.title,
        updatedAt: new Date(res.fetchedAt).toLocaleTimeString(),
        summary: [
          `Tracked Repositories (${res.repos.length}):`,
          ...repoLines,
          prLines.length ? `\nOpen Pull Requests (${res.pullRequests.length}):\n${prLines.join('\n')}` : '',
          issueLines.length ? `\nOpen Issues (${res.issues.length}):\n${issueLines.join('\n')}` : '',
          commitLines.length ? `\nRecent Commits:\n${commitLines.join('\n')}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'GitHub fetch failed');
    } finally {
      setLoading(false);
    }
  }, [config.repos, config.username, publishSnapshot, widget.id, widget.title]);

  useEffect(() => {
    void loadGitHub();
    const timer = window.setInterval(
      () => void loadGitHub(),
      Math.max(3, config.refreshMinutes || 10) * 60000
    );
    return () => window.clearInterval(timer);
  }, [loadGitHub, config.refreshMinutes]);

  useEffect(() => () => removeSnapshot(widget.id), [removeSnapshot, widget.id]);

  if (config.repos.length === 0 && !config.username.trim()) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
        <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
          Add GitHub repositories (like <code>owner/repo</code>) or enter a GitHub username to track
          commits, pull requests, and issues.
        </p>
        <button type="button" className="btn btn-primary btn-sm" onClick={onOpenSettings}>
          Configure Repositories
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div className="seg-tabs">
          <button
            type="button"
            className={`seg-tab${tab === 'repos' ? ' active' : ''}`}
            onClick={() => setTab('repos')}
          >
            Repos {data ? `(${data.repos.length})` : ''}
          </button>
          <button
            type="button"
            className={`seg-tab${tab === 'commits' ? ' active' : ''}`}
            onClick={() => setTab('commits')}
          >
            Commits
          </button>
          <button
            type="button"
            className={`seg-tab${tab === 'prs' ? ' active' : ''}`}
            onClick={() => setTab('prs')}
          >
            PRs {data ? `(${data.pullRequests.length})` : ''}
          </button>
          <button
            type="button"
            className={`seg-tab${tab === 'issues' ? ' active' : ''}`}
            onClick={() => setTab('issues')}
          >
            Issues {data ? `(${data.issues.length})` : ''}
          </button>
        </div>

        <button
          type="button"
          className="btn btn-icon btn-ghost"
          onClick={() => void loadGitHub()}
          disabled={loading}
          title="Refresh GitHub data"
          aria-label="Refresh GitHub data"
        >
          <RefreshCw size={13} />
        </button>
      </div>

      {error ? (
        <div className="status-inline error">
          <AlertCircle size={14} />
          <span>{error}</span>
        </div>
      ) : null}

      {data && data.errors.length > 0 ? (
        <div className="status-inline error" style={{ fontSize: '0.75rem' }}>
          <AlertCircle size={13} />
          <span>{data.errors[0]}</span>
        </div>
      ) : null}

      {!data && loading ? (
        <div style={{ color: 'var(--text-secondary)', fontSize: '0.84rem' }}>Fetching GitHub activity...</div>
      ) : null}

      {data && tab === 'repos' ? (
        <div className="item-list">
          {data.repos.map((repo) => (
            <div
              key={repo.fullName}
              className="item-card clickable"
              onClick={() => void bridge.openExternal(repo.htmlUrl)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') void bridge.openExternal(repo.htmlUrl);
              }}
            >
              <div className="field-row" style={{ marginBottom: 4 }}>
                <div style={{ fontWeight: 650, fontSize: '0.86rem', display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  {repo.isPrivate ? <Lock size={12} /> : <GitBranch size={12} style={{ color: 'var(--accent)' }} />}
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {repo.fullName}
                  </span>
                </div>
                <ExternalLink size={12} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
              </div>

              {repo.description ? (
                <div
                  style={{
                    fontSize: '0.77rem',
                    color: 'var(--text-secondary)',
                    marginBottom: 7,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  {repo.description}
                </div>
              ) : null}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: '0.74rem', color: 'var(--text-muted)', alignItems: 'center' }}>
                {repo.language ? <span className="pill" style={{ padding: '1px 7px', fontSize: '0.7rem' }}>{repo.language}</span> : null}
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  <Star size={11} /> {repo.stars.toLocaleString()}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  <GitFork size={11} /> {repo.forks.toLocaleString()}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  <CircleDot size={11} /> {repo.openIssues}
                </span>
                {repo.latestRelease ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: 'var(--accent-strong)' }}>
                    <Tag size={11} /> {repo.latestRelease}
                  </span>
                ) : null}
                <span style={{ marginLeft: 'auto' }}>{timeAgo(repo.pushedAt)}</span>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {data && tab === 'commits' ? (
        <div className="item-list">
          {data.commits.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>No recent commits found.</div>
          ) : (
            data.commits.map((c) => (
              <div
                key={`${c.repo}-${c.sha}`}
                className="item-card clickable"
                onClick={() => void bridge.openExternal(c.htmlUrl)}
              >
                <div style={{ fontSize: '0.82rem', fontWeight: 550, marginBottom: 4, display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                  <GitCommitHorizontal size={14} style={{ color: 'var(--accent)', flexShrink: 0, marginTop: 2 }} />
                  <span>{c.message}</span>
                </div>
                <div style={{ display: 'flex', gap: 8, fontSize: '0.73rem', color: 'var(--text-muted)', flexWrap: 'wrap' }}>
                  <code>{c.sha}</code>
                  <span>{c.repo}</span>
                  <span>by {c.author}</span>
                  <span style={{ marginLeft: 'auto' }}>{timeAgo(c.date)}</span>
                </div>
              </div>
            ))
          )}
        </div>
      ) : null}

      {data && (tab === 'prs' || tab === 'issues') ? (
        <div className="item-list">
          {(tab === 'prs' ? data.pullRequests : data.issues).length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>
              No open {tab === 'prs' ? 'pull requests' : 'issues'} across tracked repos.
            </div>
          ) : (
            (tab === 'prs' ? data.pullRequests : data.issues).map((item) => (
              <div
                key={`${item.repo}#${item.number}`}
                className="item-card clickable"
                onClick={() => void bridge.openExternal(item.htmlUrl)}
              >
                <div style={{ fontSize: '0.83rem', fontWeight: 550, display: 'flex', gap: 6, alignItems: 'flex-start', marginBottom: 5 }}>
                  {item.isPr ? (
                    <GitPullRequest size={14} style={{ color: '#a855f7', flexShrink: 0, marginTop: 2 }} />
                  ) : (
                    <CircleDot size={14} style={{ color: '#10b981', flexShrink: 0, marginTop: 2 }} />
                  )}
                  <span>{item.title}</span>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                  <span>{item.repo} #{item.number}</span>
                  <span>@{item.author}</span>
                  {item.draft ? <span className="pill" style={{ padding: '0 6px', fontSize: '0.68rem' }}>Draft</span> : null}
                  {item.labels.slice(0, 3).map((l) => (
                    <span
                      key={l.name}
                      className="pill"
                      style={{
                        padding: '0 6px',
                        fontSize: '0.68rem',
                        borderColor: `#${l.color}`,
                      }}
                    >
                      {l.name}
                    </span>
                  ))}
                  <span style={{ marginLeft: 'auto' }}>{timeAgo(item.updatedAt)}</span>
                </div>
              </div>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
};

export const GitHubWidgetSettings: React.FC<WidgetSettingsProps<GitHubWidgetConfig>> = ({
  config,
  onUpdateConfig,
  onOpenGlobalSettings,
}) => {
  const [repoInput, setRepoInput] = useState('');
  const [fetchingUser, setFetchingUser] = useState(false);
  const [notice, setNotice] = useState('');

  const addRepo = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = repoInput
      .trim()
      .replace(/^https?:\/\/github\.com\//i, '')
      .replace(/\.git$/i, '')
      .replace(/\/+$/, '');
    if (!/^[^/\s]+\/[^/\s]+$/.test(cleaned)) {
      setNotice('Enter a repo in "owner/repo" format (or paste a GitHub repo URL).');
      return;
    }
    if (!config.repos.includes(cleaned)) {
      onUpdateConfig({ repos: [...config.repos, cleaned] });
    }
    setRepoInput('');
    setNotice('');
  };

  const loadFromUsername = async () => {
    if (!config.username.trim()) return;
    setFetchingUser(true);
    setNotice('');
    try {
      const found = await bridge.fetchGitHubUserRepos(config.username.trim());
      if (found.length === 0) {
        setNotice('No public repositories found for that username.');
      } else {
        const merged = Array.from(new Set([...config.repos, ...found.slice(0, 6)]));
        onUpdateConfig({ repos: merged });
        setNotice(`Added ${found.slice(0, 6).length} recently updated repos from @${config.username.trim()}.`);
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to fetch user repos.');
    } finally {
      setFetchingUser(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>Tracked Repositories (up to 8)</div>
        <form onSubmit={addRepo} style={{ display: 'flex', gap: 8 }}>
          <input
            className="input"
            placeholder="owner/repo or https://github.com/owner/repo"
            value={repoInput}
            onChange={(e) => setRepoInput(e.target.value)}
          />
          <button type="submit" className="btn btn-primary">
            <Plus size={14} /> Add
          </button>
        </form>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input
            className="input"
            placeholder="Or enter a GitHub username to auto-import recent repos..."
            value={config.username}
            onChange={(e) => onUpdateConfig({ username: e.target.value })}
          />
          <button
            type="button"
            className="btn"
            onClick={loadFromUsername}
            disabled={fetchingUser || !config.username.trim()}
          >
            <UserSearch size={14} />
            {fetchingUser ? '...' : 'Import'}
          </button>
        </div>

        {notice ? (
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{notice}</div>
        ) : null}

        <div className="item-list">
          {config.repos.map((r) => (
            <div key={r} className="field-row" style={{ padding: '4px 6px' }}>
              <code style={{ fontSize: '0.84rem' }}>{r}</code>
              <button
                type="button"
                className="btn btn-icon btn-ghost"
                style={{ color: 'var(--danger)' }}
                onClick={() =>
                  onUpdateConfig({ repos: config.repos.filter((item) => item !== r) })
                }
                aria-label={`Remove ${r}`}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <label className="field-label">
          Default View Tab
          <select
            className="select"
            value={config.defaultTab}
            onChange={(e) =>
              onUpdateConfig({ defaultTab: e.target.value as GitHubWidgetConfig['defaultTab'] })
            }
          >
            <option value="repos">Repositories</option>
            <option value="commits">Recent Commits</option>
            <option value="prs">Pull Requests</option>
            <option value="issues">Open Issues</option>
          </select>
        </label>

        <label className="field-label">
          Refresh Interval (minutes)
          <input
            type="number"
            min={3}
            max={120}
            className="input"
            value={config.refreshMinutes}
            onChange={(e) => onUpdateConfig({ refreshMinutes: Number(e.target.value) || 10 })}
          />
        </label>
      </div>

      <div className="item-card field-row">
        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
          Need private repositories or higher rate limits (5,000 req/hr)? Add a GitHub Personal Access Token in Global Settings.
        </div>
        <button type="button" className="btn btn-sm" onClick={onOpenGlobalSettings}>
          <KeyRound size={13} /> Manage Token
        </button>
      </div>
    </div>
  );
};
