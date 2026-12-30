export const GH_OWNER = 'x3068503628-lang';
export const GH_REPO = 'rusu-space';
export const GH_BRANCH = 'main';
export const TOKEN_STORAGE_KEY = 'rusu-gh-token';

const API_BASE = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}`;

export interface CommitUpsert {
  path: string;
  base64: string;
}

export interface PhotoRecord {
  id: string;
  url: string;
  thumbUrl?: string;
  title: string;
  caption: string;
  date: string;
  location: string;
  category: string;
  featured: boolean;
}

export interface TrackRecord {
  id: string;
  title: string;
  url: string;
}

export interface DesignRecord {
  preset: string;
  nickname: string;
  greetingSub: string;
  musicTitle: string;
  musicUrl?: string;
  playlist?: TrackRecord[];
  avatar: string;
  coverArt: string;
  accentColor: string;
  bgColor: string;
  orbColors: string[];
  orbIntensity: number;
  bgPattern: string;
  patternOpacity: number;
  cardRadius: number;
  cardOpacity: number;
  cardBlur: number;
  fontStyle: string;
  widgets: Record<string, boolean>;
  socials: Record<string, string>;
}

export interface AboutRecord {
  title: string;
  bio: string;
  location: string;
  email: string;
  markdown: string;
}

export interface ShareRecord {
  id: string;
  title: string;
  category: string;
  url: string;
  description: string;
  iconText: string;
  accentTone: string;
  note: string;
  views: number;
  marks: number;
}

export interface BloggerRecord {
  name: string;
  handle: string;
  url: string;
  category: string;
  stars: number;
  bio: string;
  monogram: string;
  tone: string;
}

export interface BlogPostFields {
  slug: string;
  title: string;
  description: string;
  pubDate: string;
  category: string;
  tags: string[];
  cover: string;
  draft: boolean;
  body: string;
}

export interface ProjectFields {
  slug: string;
  title: string;
  summary: string;
  year: string;
  category: string;
  role: string;
  stack: string[];
  cover: string;
  link: string;
  repo: string;
  order: number;
  draft: boolean;
  body: string;
}

function ghHeaders(token: string, extra?: Record<string, string>): Record<string, string> {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token.trim()}`,
    'X-GitHub-Api-Version': '2022-11-28',
    ...(extra ?? {}),
  };
}

export function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToUtf8(b64: string): string {
  const clean = b64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = res.indexOf(',');
      if (commaIdx === -1) return reject(new Error('无法读取文件内容'));
      resolve(res.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(new Error('读取文件失败'));
    reader.readAsDataURL(blob);
  });
}

export function dataUrlToBase64(dataUrl: string): string {
  const commaIdx = dataUrl.indexOf(',');
  return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
}

export async function verifyToken(token: string): Promise<{ ok: boolean; login?: string; error?: string }> {
  const clean = token.trim();
  if (!clean) return { ok: false, error: '请输入 GitHub 专属密钥' };
  try {
    const res = await fetch(API_BASE, { headers: ghHeaders(clean), cache: 'no-store' });
    if (res.status === 401) return { ok: false, error: '密钥无效或已过期，请重新检查粘贴' };
    if (res.status === 404) return { ok: false, error: '密钥没有 rusu-space 仓库的访问权限' };
    if (!res.ok) return { ok: false, error: `GitHub 验证失败（HTTP ${res.status}）` };
    const repo = (await res.json()) as { permissions?: { push?: boolean }; owner?: { login?: string } };
    if (repo.permissions && repo.permissions.push === false) {
      return { ok: false, error: '密钥只有只读权限，请把 Contents 改成 Read and write' };
    }

    // Fine-grained tokens may omit repo.permissions.push; verify /user or ref read
    let login = repo.owner?.login || GH_OWNER;
    try {
      const userRes = await fetch('https://api.github.com/user', { headers: ghHeaders(clean), cache: 'no-store' });
      if (userRes.ok) {
        const u = (await userRes.json()) as { login?: string };
        if (u.login) login = u.login;
      }
    } catch {
      // Optional call
    }
    return { ok: true, login };
  } catch {
    return { ok: false, error: '网络无法连接 GitHub，请稍后重试或切换网络' };
  }
}

export async function readFileText(token: string, repoPath: string): Promise<string | null> {
  const encodedPath = repoPath.split('/').map(encodeURIComponent).join('/');
  const res = await fetch(`${API_BASE}/contents/${encodedPath}?ref=${GH_BRANCH}`, {
    headers: ghHeaders(token),
    cache: 'no-store',
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`读取 ${repoPath} 失败（HTTP ${res.status}）`);
  const data = (await res.json()) as { content?: string; encoding?: string };
  if (data.content && data.encoding === 'base64') {
    return base64ToUtf8(data.content);
  }
  return '';
}

export async function readJson<T>(token: string, repoPath: string, fallback: T): Promise<T> {
  const raw = await readFileText(token, repoPath);
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function listMarkdownFiles(token: string, dirPath: string): Promise<string[]> {
  const encodedPath = dirPath.split('/').map(encodeURIComponent).join('/');
  const res = await fetch(`${API_BASE}/contents/${encodedPath}?ref=${GH_BRANCH}`, {
    headers: ghHeaders(token),
    cache: 'no-store',
  });
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`读取目录 ${dirPath} 失败（HTTP ${res.status}）`);
  const items = (await res.json()) as { name: string; type: string }[];
  if (!Array.isArray(items)) return [];
  return items
    .filter((it) => it.type === 'file' && it.name.endsWith('.md') && it.name !== '_template.md')
    .map((it) => it.name);
}

export async function commitFiles(
  token: string,
  message: string,
  upserts: CommitUpsert[],
  deletes: string[] = []
): Promise<{ commitSha: string; commitUrl: string }> {
  const clean = token.trim();
  const refRes = await fetch(`${API_BASE}/git/ref/heads/${GH_BRANCH}`, {
    headers: ghHeaders(clean),
    cache: 'no-store',
  });
  if (!refRes.ok) {
    if (refRes.status === 401 || refRes.status === 403) {
      throw new Error('密钥无写入权限或已过期，请检查 Contents: Read and write');
    }
    throw new Error(`获取分支信息失败（HTTP ${refRes.status}）`);
  }
  const refData = (await refRes.json()) as { object: { sha: string } };
  const baseCommitSha = refData.object.sha;

  const commitRes = await fetch(`${API_BASE}/git/commits/${baseCommitSha}`, {
    headers: ghHeaders(clean),
    cache: 'no-store',
  });
  if (!commitRes.ok) throw new Error(`读取最新提交失败（HTTP ${commitRes.status}）`);
  const commitData = (await commitRes.json()) as { tree: { sha: string } };
  const baseTreeSha = commitData.tree.sha;

  const treeEntries: { path: string; mode: string; type: string; sha: string | null }[] = [];

  for (const item of upserts) {
    const blobRes = await fetch(`${API_BASE}/git/blobs`, {
      method: 'POST',
      headers: ghHeaders(clean, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ content: item.base64, encoding: 'base64' }),
    });
    if (!blobRes.ok) {
      if (blobRes.status === 403) {
        throw new Error('没有写入仓库的权限，请确认密钥的 Contents 已设为 Read and write');
      }
      throw new Error(`上传文件 ${item.path} 失败（HTTP ${blobRes.status}）`);
    }
    const blobData = (await blobRes.json()) as { sha: string };
    treeEntries.push({
      path: item.path.replace(/^\/+/, ''),
      mode: '100644',
      type: 'blob',
      sha: blobData.sha,
    });
  }

  for (const delPath of deletes) {
    treeEntries.push({
      path: delPath.replace(/^\/+/, ''),
      mode: '100644',
      type: 'blob',
      sha: null,
    });
  }

  const newTreeRes = await fetch(`${API_BASE}/git/trees`, {
    method: 'POST',
    headers: ghHeaders(clean, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ base_tree: baseTreeSha, tree: treeEntries }),
  });
  if (!newTreeRes.ok) throw new Error(`创建文件树失败（HTTP ${newTreeRes.status}）`);
  const newTreeData = (await newTreeRes.json()) as { sha: string };

  const newCommitRes = await fetch(`${API_BASE}/git/commits`, {
    method: 'POST',
    headers: ghHeaders(clean, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      message,
      tree: newTreeData.sha,
      parents: [baseCommitSha],
    }),
  });
  if (!newCommitRes.ok) throw new Error(`创建提交失败（HTTP ${newCommitRes.status}）`);
  const newCommitData = (await newCommitRes.json()) as { sha: string; html_url: string };

  const patchRes = await fetch(`${API_BASE}/git/refs/heads/${GH_BRANCH}`, {
    method: 'PATCH',
    headers: ghHeaders(clean, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ sha: newCommitData.sha }),
  });
  if (!patchRes.ok) throw new Error(`更新分支失败（HTTP ${patchRes.status}）`);

  return { commitSha: newCommitData.sha, commitUrl: newCommitData.html_url };
}

function loadImageElement(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('图片解码失败，请确认是有效的 JPG/PNG/WebP 图片'));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) return reject(new Error('图片压缩失败'));
        resolve(blob);
      },
      mime,
      quality
    );
  });
}

export async function compressImageToWebp(
  file: Blob,
  maxDim: number,
  quality: number
): Promise<{ base64: string; ext: 'webp' | 'jpg'; kb: number }> {
  const img = await loadImageElement(file);
  const w0 = img.naturalWidth || img.width;
  const h0 = img.naturalHeight || img.height;
  const scale = Math.min(1, maxDim / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * scale));
  const h = Math.max(1, Math.round(h0 * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器不支持图片处理');
  ctx.drawImage(img, 0, 0, w, h);

  let blob = await canvasToBlob(canvas, 'image/webp', quality);
  let ext: 'webp' | 'jpg' = 'webp';
  if (blob.type !== 'image/webp') {
    blob = await canvasToBlob(canvas, 'image/jpeg', quality);
    ext = 'jpg';
  }
  const base64 = await blobToBase64(blob);
  return { base64, ext, kb: Math.round((blob.size / 1024) * 10) / 10 };
}

function drawCoverImage(ctx: CanvasRenderingContext2D, img: HTMLImageElement, size: number) {
  const w0 = img.naturalWidth || img.width;
  const h0 = img.naturalHeight || img.height;
  const side = Math.min(w0, h0);
  const sx = (w0 - side) / 2;
  const sy = (h0 - side) / 2;
  ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
}

export async function makeAvatarAssets(
  file: Blob
): Promise<{ avatarJpg: string; faviconPng: string; touchPng: string }> {
  const img = await loadImageElement(file);

  // 1. 320x320 JPEG avatar
  const c1 = document.createElement('canvas');
  c1.width = 320;
  c1.height = 320;
  const ctx1 = c1.getContext('2d')!;
  drawCoverImage(ctx1, img, 320);
  const avatarJpg = await blobToBase64(await canvasToBlob(c1, 'image/jpeg', 0.86));

  // 2. 128x128 circular PNG favicon
  const c2 = document.createElement('canvas');
  c2.width = 128;
  c2.height = 128;
  const ctx2 = c2.getContext('2d')!;
  ctx2.beginPath();
  ctx2.arc(64, 64, 64, 0, Math.PI * 2);
  ctx2.closePath();
  ctx2.clip();
  drawCoverImage(ctx2, img, 128);
  const faviconPng = await blobToBase64(await canvasToBlob(c2, 'image/png'));

  // 3. 180x180 rounded-rect PNG apple-touch-icon
  const c3 = document.createElement('canvas');
  c3.width = 180;
  c3.height = 180;
  const ctx3 = c3.getContext('2d')!;
  const r = 38;
  ctx3.beginPath();
  ctx3.moveTo(r, 0);
  ctx3.lineTo(180 - r, 0);
  ctx3.quadraticCurveTo(180, 0, 180, r);
  ctx3.lineTo(180, 180 - r);
  ctx3.quadraticCurveTo(180, 180, 180 - r, 180);
  ctx3.lineTo(r, 180);
  ctx3.quadraticCurveTo(0, 180, 0, 180 - r);
  ctx3.lineTo(0, r);
  ctx3.quadraticCurveTo(0, 0, r, 0);
  ctx3.closePath();
  ctx3.clip();
  drawCoverImage(ctx3, img, 180);
  const touchPng = await blobToBase64(await canvasToBlob(c3, 'image/png'));

  return { avatarJpg, faviconPng, touchPng };
}

export function sanitizeSlug(raw: string, prefix: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  if (!cleaned || cleaned === '_template') {
    const now = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return `${prefix}-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`;
  }
  return cleaned;
}

export function parseFrontmatter(raw: string): { data: Record<string, unknown>; body: string } {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return { data: {}, body: raw };
  const data: Record<string, unknown> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const m = line.match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
    if (!m) continue;
    const key = m[1];
    const val = m[2].trim();
    if (val === 'true') data[key] = true;
    else if (val === 'false') data[key] = false;
    else if (/^-?\d+(\.\d+)?$/.test(val) && key === 'order') data[key] = Number(val);
    else if (val.startsWith('[') && val.endsWith(']')) {
      try {
        data[key] = JSON.parse(val);
      } catch {
        data[key] = val
          .slice(1, -1)
          .split(',')
          .map((s) => s.trim().replace(/^["']|["']$/g, ''))
          .filter(Boolean);
      }
    } else if (val.startsWith('"') && val.endsWith('"')) {
      try {
        data[key] = JSON.parse(val);
      } catch {
        data[key] = val.slice(1, -1);
      }
    } else if (val.startsWith("'") && val.endsWith("'")) {
      data[key] = val.slice(1, -1);
    } else {
      data[key] = val;
    }
  }
  return { data, body: match[2].trimStart() };
}

export function buildBlogMarkdown(fields: BlogPostFields): string {
  const title = fields.title.trim();
  const description = (fields.description.trim() || title).slice(0, 260);
  const pubDate = /^\d{4}-\d{2}-\d{2}$/.test(fields.pubDate)
    ? fields.pubDate
    : new Date().toISOString().slice(0, 10);
  const category = fields.category.trim() || '随笔';
  const tags = fields.tags.map((t) => t.trim()).filter(Boolean).slice(0, 12);
  const lines = [
    '---',
    `title: ${JSON.stringify(title)}`,
    `description: ${JSON.stringify(description)}`,
    `pubDate: ${pubDate}`,
    `category: ${JSON.stringify(category)}`,
    `tags: ${JSON.stringify(tags)}`,
  ];
  if (fields.cover.trim()) lines.push(`cover: ${JSON.stringify(fields.cover.trim())}`);
  lines.push('featured: false');
  lines.push(`draft: ${fields.draft ? 'true' : 'false'}`);
  lines.push('---', '', fields.body.trim(), '');
  return lines.join('\n');
}

export function buildProjectMarkdown(fields: ProjectFields): string {
  const title = fields.title.trim();
  const summary = (fields.summary.trim() || title).slice(0, 260);
  const lines = [
    '---',
    `title: ${JSON.stringify(title)}`,
    `summary: ${JSON.stringify(summary)}`,
    `year: ${JSON.stringify(fields.year.trim() || String(new Date().getFullYear()))}`,
    `category: ${JSON.stringify(fields.category.trim() || '个人项目')}`,
    `role: ${JSON.stringify(fields.role.trim() || '独立创作')}`,
    `stack: ${JSON.stringify(fields.stack.map((s) => s.trim()).filter(Boolean).slice(0, 10))}`,
    `cover: ${JSON.stringify(fields.cover.trim() || '/images/project-1.svg')}`,
  ];
  if (fields.link.trim()) lines.push(`link: ${JSON.stringify(fields.link.trim())}`);
  if (fields.repo.trim()) lines.push(`repo: ${JSON.stringify(fields.repo.trim())}`);
  lines.push('featured: true');
  lines.push(`order: ${Math.max(1, Math.round(Number(fields.order) || 10))}`);
  lines.push(`draft: ${fields.draft ? 'true' : 'false'}`);
  lines.push('---', '', (fields.body.trim() || summary), '');
  return lines.join('\n');
}

export function isBlockedMusicPage(url: string): boolean {
  return /music\.163\.com\/(#\/)?song|y\.qq\.com|kugou\.com|kuwo\.cn|bilibili\.com/i.test(String(url || ''));
}
