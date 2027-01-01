import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';

export interface ObsidianNoteSummary {
  relativePath: string; // POSIX-style relative path, e.g. "Projects/Idea.md"
  title: string;
  folder: string;
  modifiedAt: string;
  size: number;
  excerpt: string;
  tags: string[];
  openTasks: string[];
}

export interface ObsidianScanResult {
  vaultPath: string;
  vaultName: string;
  scannedAt: string;
  totalNotes: number;
  modifiedToday: number;
  notes: ObsidianNoteSummary[];
  openTasks: Array<{ noteTitle: string; relativePath: string; text: string }>;
}

const IGNORED_DIRS = new Set([
  '.obsidian',
  '.git',
  '.trash',
  '.smart-env',
  'node_modules',
  '.DS_Store',
]);

function assertInsideVault(vaultPath: string, targetPath: string): string {
  const root = resolve(vaultPath);
  const full = resolve(targetPath);
  const rootWithSep = root.endsWith(sep) ? root : root + sep;
  if (full !== root && !full.startsWith(rootWithSep)) {
    throw new Error('Invalid note path outside Obsidian vault.');
  }
  return full;
}

function sanitizeFileName(raw: string): string {
  return raw
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/\.+$/, '')
    .slice(0, 120);
}

function toPosix(p: string): string {
  return p.split(sep).join('/');
}

function parseNoteMetadata(content: string): {
  excerpt: string;
  tags: string[];
  openTasks: string[];
} {
  let body = content;
  const tagSet = new Set<string>();

  // Extract & strip YAML frontmatter if present
  const fmMatch = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(content);
  if (fmMatch) {
    const fm = fmMatch[1];
    body = content.slice(fmMatch[0].length);

    // Match inline YAML tags: tags: [a, b] or tags: a, b
    const inlineTags = /^tags:\s*\[([^\]]+)\]/im.exec(fm);
    if (inlineTags) {
      for (const t of inlineTags[1].split(',')) {
        const clean = t.trim().replace(/^["'#]+|["']+$/g, '');
        if (clean) tagSet.add(clean);
      }
    } else {
      const listBlock = /^tags:\s*\r?\n((?:\s*-\s*.+\r?\n?)+)/im.exec(fm);
      if (listBlock) {
        for (const line of listBlock[1].split(/\r?\n/)) {
          const item = line.replace(/^\s*-\s*/, '').trim().replace(/^["'#]+|["']+$/g, '');
          if (item) tagSet.add(item);
        }
      }
    }
  }

  // Extract inline #tags from body (ignoring headings and hex colors)
  const inlineTagRegex = /(?:^|\s)#([a-zA-Z][a-zA-Z0-9_/-]{1,32})/g;
  let m: RegExpExecArray | null;
  while ((m = inlineTagRegex.exec(body)) !== null) {
    tagSet.add(m[1]);
    if (tagSet.size >= 8) break;
  }

  // Extract open tasks: - [ ] ...
  const openTasks: string[] = [];
  for (const line of body.split(/\r?\n/)) {
    const taskMatch = /^\s*[-*]\s+\[\s\]\s+(.+)$/.exec(line);
    if (taskMatch) {
      const cleaned = taskMatch[1].trim();
      if (cleaned) openTasks.push(cleaned);
      if (openTasks.length >= 10) break;
    }
  }

  // Build readable plain-text excerpt
  const excerpt = body
    .replace(/```[\s\S]*?```/g, ' [code] ')
    .replace(/!\[\[[^\]]+\]\]/g, '')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);

  return {
    excerpt,
    tags: Array.from(tagSet).slice(0, 6),
    openTasks,
  };
}

export function scanObsidianVault(params: {
  vaultPath: string;
  maxNotes?: number;
  searchQuery?: string;
}): ObsidianScanResult {
  const vaultPath = params.vaultPath?.trim();
  if (!vaultPath || !existsSync(vaultPath)) {
    throw new Error('Obsidian vault folder not found. Check the vault path in widget settings.');
  }

  const root = resolve(vaultPath);
  const vaultName = basename(root);
  const maxNotes = Math.max(5, Math.min(60, params.maxNotes ?? 20));
  const query = (params.searchQuery ?? '').trim().toLowerCase();

  const fileEntries: Array<{ fullPath: string; relPath: string; mtimeMs: number; size: number }> = [];

  const walk = (dir: string, depth: number) => {
    if (depth > 8 || fileEntries.length > 4000) return;
    let items;
    try {
      items = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of items) {
      if (entry.name.startsWith('.') || IGNORED_DIRS.has(entry.name)) continue;
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath, depth + 1);
      } else if (entry.isFile() && extname(entry.name).toLowerCase() === '.md') {
        try {
          const st = statSync(fullPath);
          fileEntries.push({
            fullPath,
            relPath: toPosix(relative(root, fullPath)),
            mtimeMs: st.mtimeMs,
            size: st.size,
          });
        } catch {
          // skip unreadable file
        }
      }
    }
  };

  walk(root, 0);
  fileEntries.sort((a, b) => b.mtimeMs - a.mtimeMs);

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const modifiedToday = fileEntries.filter((f) => f.mtimeMs >= startOfToday.getTime()).length;

  // Read metadata for recent files (or wider set when searching)
  const inspectLimit = query ? Math.min(fileEntries.length, 250) : Math.min(fileEntries.length, maxNotes + 10);
  const notes: ObsidianNoteSummary[] = [];
  const openTasks: Array<{ noteTitle: string; relativePath: string; text: string }> = [];

  for (const entry of fileEntries.slice(0, inspectLimit)) {
    const title = basename(entry.relPath, '.md');
    const dirPart = toPosix(dirname(entry.relPath));
    const folder = dirPart === '.' ? '' : dirPart;

    let content = '';
    try {
      // Only read first 24 KB for fast scanning
      const buf = readFileSync(entry.fullPath, 'utf-8');
      content = buf.slice(0, 24000);
    } catch {
      // ignore
    }

    const meta = parseNoteMetadata(content);

    if (query) {
      const hay = `${title} ${entry.relPath} ${meta.tags.join(' ')} ${meta.excerpt}`.toLowerCase();
      if (!hay.includes(query)) continue;
    }

    notes.push({
      relativePath: entry.relPath,
      title,
      folder,
      modifiedAt: new Date(entry.mtimeMs).toISOString(),
      size: entry.size,
      excerpt: meta.excerpt,
      tags: meta.tags,
      openTasks: meta.openTasks,
    });

    for (const task of meta.openTasks) {
      if (openTasks.length < 30) {
        openTasks.push({
          noteTitle: title,
          relativePath: entry.relPath,
          text: task,
        });
      }
    }

    if (notes.length >= maxNotes) break;
  }

  return {
    vaultPath: root,
    vaultName,
    scannedAt: new Date().toISOString(),
    totalNotes: fileEntries.length,
    modifiedToday,
    notes,
    openTasks,
  };
}

export function readObsidianNote(params: {
  vaultPath: string;
  relativePath: string;
}): { title: string; relativePath: string; content: string; modifiedAt: string } {
  const fullPath = assertInsideVault(params.vaultPath, join(params.vaultPath, params.relativePath));
  if (!existsSync(fullPath)) {
    throw new Error('Note file no longer exists.');
  }
  const content = readFileSync(fullPath, 'utf-8');
  const st = statSync(fullPath);
  return {
    title: basename(fullPath, '.md'),
    relativePath: toPosix(relative(resolve(params.vaultPath), fullPath)),
    content,
    modifiedAt: new Date(st.mtimeMs).toISOString(),
  };
}

export function createObsidianQuickNote(params: {
  vaultPath: string;
  folder?: string;
  title: string;
  content: string;
  tags?: string[];
}): { relativePath: string; title: string } {
  const vaultRoot = resolve(params.vaultPath);
  if (!existsSync(vaultRoot)) {
    throw new Error('Obsidian vault folder not found.');
  }

  const now = new Date();
  const fallbackTitle = `Quick Note ${now.toISOString().slice(0, 16).replace('T', ' ').replace(':', '-')}`;
  const cleanTitle = sanitizeFileName(params.title || fallbackTitle) || fallbackTitle;
  const subFolder = (params.folder ?? '').trim().replace(/^[/\\]+|[/\\]+$/g, '');
  const targetDir = subFolder
    ? assertInsideVault(vaultRoot, join(vaultRoot, subFolder))
    : vaultRoot;

  mkdirSync(targetDir, { recursive: true });

  let fileName = `${cleanTitle}.md`;
  let targetFile = assertInsideVault(vaultRoot, join(targetDir, fileName));
  if (existsSync(targetFile)) {
    const suffix = `${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
    fileName = `${cleanTitle} ${suffix}.md`;
    targetFile = assertInsideVault(vaultRoot, join(targetDir, fileName));
  }

  const cleanTags = (params.tags ?? [])
    .map((t) => t.trim().replace(/^#/, ''))
    .filter(Boolean);

  const frontmatterLines = [
    '---',
    `created: ${now.toISOString()}`,
    ...(cleanTags.length > 0 ? [`tags: [${cleanTags.join(', ')}]`] : []),
    'source: lifeboard',
    '---',
    '',
  ];

  const fileBody = `${frontmatterLines.join('\n')}${params.content.trim()}\n`;
  writeFileSync(targetFile, fileBody, 'utf-8');

  return {
    relativePath: toPosix(relative(vaultRoot, targetFile)),
    title: basename(targetFile, '.md'),
  };
}

export function appendObsidianDailyNote(params: {
  vaultPath: string;
  dailyFolder?: string;
  text: string;
}): { relativePath: string; title: string } {
  const vaultRoot = resolve(params.vaultPath);
  if (!existsSync(vaultRoot)) {
    throw new Error('Obsidian vault folder not found.');
  }
  const cleanText = params.text.trim();
  if (!cleanText) {
    throw new Error('Please enter a note to append.');
  }

  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const dateName = `${yyyy}-${mm}-${dd}`;
  const timeStamp = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const subFolder = (params.dailyFolder ?? '').trim().replace(/^[/\\]+|[/\\]+$/g, '');
  const targetDir = subFolder
    ? assertInsideVault(vaultRoot, join(vaultRoot, subFolder))
    : vaultRoot;

  mkdirSync(targetDir, { recursive: true });

  const targetFile = assertInsideVault(vaultRoot, join(targetDir, `${dateName}.md`));
  const line = `- **${timeStamp}** ${cleanText}\n`;

  if (existsSync(targetFile)) {
    const existing = readFileSync(targetFile, 'utf-8');
    const sepNewline = existing.endsWith('\n') ? '' : '\n';
    writeFileSync(targetFile, `${existing}${sepNewline}${line}`, 'utf-8');
  } else {
    const header = `# ${dateName}\n\n${line}`;
    writeFileSync(targetFile, header, 'utf-8');
  }

  return {
    relativePath: toPosix(relative(vaultRoot, targetFile)),
    title: dateName,
  };
}
