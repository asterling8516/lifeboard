import { getSecret } from './storage';

export interface GitHubRepoSummary {
  fullName: string;
  description: string | null;
  htmlUrl: string;
  language: string | null;
  stars: number;
  forks: number;
  openIssues: number;
  defaultBranch: string;
  pushedAt: string;
  isPrivate: boolean;
  latestRelease?: string;
}

export interface GitHubCommitItem {
  repo: string;
  sha: string;
  message: string;
  author: string;
  date: string;
  htmlUrl: string;
}

export interface GitHubIssueOrPr {
  repo: string;
  number: number;
  title: string;
  author: string;
  state: string;
  isPr: boolean;
  draft?: boolean;
  labels: Array<{ name: string; color: string }>;
  updatedAt: string;
  htmlUrl: string;
}

export interface GitHubTrackerResponse {
  fetchedAt: string;
  rateLimitRemaining?: number;
  repos: GitHubRepoSummary[];
  commits: GitHubCommitItem[];
  pullRequests: GitHubIssueOrPr[];
  issues: GitHubIssueOrPr[];
  errors: string[];
}

function buildHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Lifeboard/0.1',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token && token.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }
  return headers;
}

async function ghFetch<T>(url: string, headers: Record<string, string>): Promise<{ data: T; remaining?: number }> {
  const res = await fetch(url, { headers });
  const remHeader = res.headers.get('x-ratelimit-remaining');
  const remaining = remHeader ? Number(remHeader) : undefined;
  if (!res.ok) {
    let msg = `GitHub API ${res.status}`;
    try {
      const errJson = (await res.json()) as { message?: string };
      if (errJson.message) msg = errJson.message;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  const data = (await res.json()) as T;
  return { data, remaining };
}

export interface GitHubAccountRepoItem {
  fullName: string;
  name: string;
  owner: string;
  isPrivate: boolean;
  description: string | null;
  language: string | null;
  stars: number;
  pushedAt: string;
}

export interface GitHubAccountReposResponse {
  authenticated: boolean;
  login?: string;
  repos: GitHubAccountRepoItem[];
}

export async function fetchAuthenticatedUserRepos(): Promise<GitHubAccountReposResponse> {
  const token = getSecret('githubToken');
  if (!token) {
    return { authenticated: false, repos: [] };
  }
  const headers = buildHeaders(token);

  let login: string | undefined;
  try {
    const me = await ghFetch<{ login: string }>('https://api.github.com/user', headers);
    login = me.data.login;
  } catch {
    // Non-fatal; continue to fetch repos
  }

  const { data } = await ghFetch<
    Array<{
      full_name: string;
      name: string;
      private: boolean;
      description: string | null;
      language: string | null;
      stargazers_count: number;
      pushed_at: string;
      owner?: { login?: string };
    }>
  >(
    'https://api.github.com/user/repos?affiliation=owner,collaborator,organization_member&sort=pushed&per_page=100',
    headers
  );

  return {
    authenticated: true,
    login,
    repos: data.map((r) => ({
      fullName: r.full_name,
      name: r.name,
      owner: r.owner?.login ?? r.full_name.split('/')[0],
      isPrivate: Boolean(r.private),
      description: r.description,
      language: r.language,
      stars: r.stargazers_count,
      pushedAt: r.pushed_at,
    })),
  };
}

export async function fetchUserRepos(username: string): Promise<string[]> {
  const clean = username.trim();
  if (!clean) return [];
  const token = getSecret('githubToken');
  const headers = buildHeaders(token);
  const { data } = await ghFetch<Array<{ full_name: string }>>(
    `https://api.github.com/users/${encodeURIComponent(clean)}/repos?sort=pushed&per_page=10`,
    headers
  );
  return data.map((r) => r.full_name);
}

export async function fetchGitHubTracker(params: {
  repos: string[];
  username?: string;
  includeCommits?: boolean;
  includePrs?: boolean;
  includeIssues?: boolean;
}): Promise<GitHubTrackerResponse> {
  const token = getSecret('githubToken');
  const headers = buildHeaders(token);
  const errors: string[] = [];
  let rateLimitRemaining: number | undefined;

  let repoList = params.repos
    .map((r) => r.trim())
    .filter((r) => /^[^/\s]+\/[^/\s]+$/.test(r));

  if (repoList.length === 0 && params.username?.trim()) {
    try {
      repoList = await fetchUserRepos(params.username.trim());
    } catch (err) {
      errors.push(`User lookup failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // Cap at 8 repos per fetch to stay respectful of API limits
  const activeRepos = repoList.slice(0, 8);
  const repos: GitHubRepoSummary[] = [];
  const commits: GitHubCommitItem[] = [];
  const pullRequests: GitHubIssueOrPr[] = [];
  const issues: GitHubIssueOrPr[] = [];

  await Promise.all(
    activeRepos.map(async (fullName) => {
      try {
        const repoRes = await ghFetch<{
          full_name: string;
          description: string | null;
          html_url: string;
          language: string | null;
          stargazers_count: number;
          forks_count: number;
          open_issues_count: number;
          default_branch: string;
          pushed_at: string;
          private: boolean;
        }>(`https://api.github.com/repos/${fullName}`, headers);

        if (repoRes.remaining !== undefined) rateLimitRemaining = repoRes.remaining;

        let latestRelease: string | undefined;
        try {
          const relRes = await ghFetch<{ tag_name: string }>(
            `https://api.github.com/repos/${fullName}/releases/latest`,
            headers
          );
          latestRelease = relRes.data.tag_name;
        } catch {
          // Many repos have no releases — totally fine
        }

        repos.push({
          fullName: repoRes.data.full_name,
          description: repoRes.data.description,
          htmlUrl: repoRes.data.html_url,
          language: repoRes.data.language,
          stars: repoRes.data.stargazers_count,
          forks: repoRes.data.forks_count,
          openIssues: repoRes.data.open_issues_count,
          defaultBranch: repoRes.data.default_branch,
          pushedAt: repoRes.data.pushed_at,
          isPrivate: repoRes.data.private,
          latestRelease,
        });

        if (params.includeCommits !== false) {
          try {
            const commitRes = await ghFetch<
              Array<{
                sha: string;
                html_url: string;
                commit: {
                  message: string;
                  author: { name: string; date: string };
                };
              }>
            >(`https://api.github.com/repos/${fullName}/commits?per_page=4`, headers);
            if (commitRes.remaining !== undefined) rateLimitRemaining = commitRes.remaining;
            for (const c of commitRes.data) {
              commits.push({
                repo: fullName,
                sha: c.sha.slice(0, 7),
                message: c.commit.message.split('\n')[0],
                author: c.commit.author?.name ?? 'Unknown',
                date: c.commit.author?.date ?? '',
                htmlUrl: c.html_url,
              });
            }
          } catch (err) {
            errors.push(`${fullName} commits: ${err instanceof Error ? err.message : String(err)}`);
          }
        }

        if (params.includePrs !== false || params.includeIssues !== false) {
          try {
            const issueRes = await ghFetch<
              Array<{
                number: number;
                title: string;
                state: string;
                draft?: boolean;
                updated_at: string;
                html_url: string;
                pull_request?: unknown;
                user?: { login: string };
                labels?: Array<{ name: string; color: string }>;
              }>
            >(`https://api.github.com/repos/${fullName}/issues?state=open&per_page=10&sort=updated`, headers);
            if (issueRes.remaining !== undefined) rateLimitRemaining = issueRes.remaining;

            for (const item of issueRes.data) {
              const isPr = Boolean(item.pull_request);
              const entry: GitHubIssueOrPr = {
                repo: fullName,
                number: item.number,
                title: item.title,
                author: item.user?.login ?? 'unknown',
                state: item.state,
                isPr,
                draft: item.draft,
                labels: (item.labels ?? []).map((l) => ({ name: l.name, color: l.color })),
                updatedAt: item.updated_at,
                htmlUrl: item.html_url,
              };
              if (isPr && params.includePrs !== false) {
                pullRequests.push(entry);
              } else if (!isPr && params.includeIssues !== false) {
                issues.push(entry);
              }
            }
          } catch (err) {
            errors.push(`${fullName} issues: ${err instanceof Error ? err.message : String(err)}`);
          }
        }
      } catch (err) {
        errors.push(`${fullName}: ${err instanceof Error ? err.message : String(err)}`);
      }
    })
  );

  repos.sort((a, b) => b.pushedAt.localeCompare(a.pushedAt));
  commits.sort((a, b) => b.date.localeCompare(a.date));
  pullRequests.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  issues.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return {
    fetchedAt: new Date().toISOString(),
    rateLimitRemaining,
    repos,
    commits: commits.slice(0, 20),
    pullRequests: pullRequests.slice(0, 20),
    issues: issues.slice(0, 20),
    errors,
  };
}
