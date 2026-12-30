import fs from 'node:fs';
import path from 'node:path';

const ALLOWED_IMG_EXT = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const ALLOWED_PATTERNS = new Set(['dots', 'grid', 'diagonal', 'none']);
const ALLOWED_FONTS = new Set(['serif', 'sans']);
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_BODY_BYTES = 12 * 1024 * 1024;

function cleanHex(val, fallback) {
  return typeof val === 'string' && HEX_RE.test(val.trim()) ? val.trim().toLowerCase() : fallback;
}

function clamp(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function makeTimestampSlug(prefix) {
  const now = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${prefix}-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`;
}

function sanitizeSlug(raw, prefix) {
  const cleaned = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  if (!cleaned || cleaned === '_template' || !SLUG_RE.test(cleaned)) {
    return makeTimestampSlug(prefix);
  }
  return cleaned;
}

function sanitizeUrl(raw) {
  const val = String(raw ?? '').trim();
  if (!val) return '';
  if (val.startsWith('/') && !val.startsWith('//')) return val.slice(0, 300);
  if (/^https?:\/\//i.test(val)) return val.slice(0, 500);
  return '';
}

async function saveDataImage(dataUrl, baseName, targetDir, publicPrefix) {
  if (typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const mime = match[1];
  const ext = ALLOWED_IMG_EXT[mime];
  if (!ext) return null;
  const buf = Buffer.from(match[2], 'base64');
  if (buf.length === 0 || buf.length > 6 * 1024 * 1024) return null;
  fs.mkdirSync(targetDir, { recursive: true });
  if (mime !== 'image/gif') {
    try {
      const { default: sharp } = await import('sharp');
      const fileName = `${baseName}.webp`;
      await sharp(buf)
        .rotate()
        .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 82, effort: 5 })
        .toFile(path.join(targetDir, fileName));
      return `${publicPrefix}/${fileName}`;
    } catch {
      // Fall back to raw write if sharp is unavailable
    }
  }
  const fileName = `${baseName}.${ext}`;
  fs.writeFileSync(path.join(targetDir, fileName), buf);
  return `${publicPrefix}/${fileName}`;
}

function readJsonBody(req, res) {
  return new Promise((resolve) => {
    const chunks = [];
    let total = 0;
    let aborted = false;

    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        aborted = true;
        sendJson(res, 413, { ok: false, error: '请求内容过大（最大 12MB）' });
        req.destroy();
        resolve(null);
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (aborted) return;
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch (err) {
        sendJson(res, 400, { ok: false, error: 'JSON 格式错误' });
        resolve(null);
      }
    });

    req.on('error', () => {
      if (!aborted) {
        sendJson(res, 500, { ok: false, error: '读取请求失败' });
        resolve(null);
      }
    });
  });
}

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

function parseSimpleFrontmatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return { data: {}, body: raw };
  const fmText = match[1];
  const body = match[2];
  const data = {};

  for (const line of fmText.split(/\r?\n/)) {
    const m = line.match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
    if (!m) continue;
    const key = m[1];
    let val = m[2].trim();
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
  return { data, body };
}

function ensureSafeFilePath(baseDir, slug) {
  const resolved = path.resolve(baseDir, `${slug}.md`);
  if (!resolved.startsWith(path.resolve(baseDir) + path.sep)) return null;
  return resolved;
}

async function syncAvatarFavicon(avatarPublicPath, rootDir) {
  try {
    const absAvatar = path.join(rootDir, 'public', avatarPublicPath.replace(/^\//, ''));
    if (!fs.existsSync(absAvatar)) return;
    const { default: sharp } = await import('sharp');
    const circleMask = Buffer.from(
      '<svg width="128" height="128" viewBox="0 0 128 128" xmlns="http://www.w3.org/2000/svg"><circle cx="64" cy="64" r="64" fill="#fff"/></svg>'
    );
    const roundMask = Buffer.from(
      '<svg width="180" height="180" viewBox="0 0 180 180" xmlns="http://www.w3.org/2000/svg"><rect width="180" height="180" rx="38" ry="38" fill="#fff"/></svg>'
    );
    await sharp(absAvatar)
      .rotate()
      .resize(128, 128, { fit: 'cover' })
      .composite([{ input: circleMask, blend: 'dest-in' }])
      .png({ compressionLevel: 9 })
      .toFile(path.join(rootDir, 'public', 'favicon.png'));
    await sharp(absAvatar)
      .rotate()
      .resize(180, 180, { fit: 'cover' })
      .composite([{ input: roundMask, blend: 'dest-in' }])
      .png({ compressionLevel: 9 })
      .toFile(path.join(rootDir, 'public', 'apple-touch-icon.png'));
  } catch {
    // Ignore favicon sync failure if sharp is unavailable
  }
}

export function localCmsPlugin() {
  return {
    name: 'local-cms-plugin',
    configureServer(server) {
      const rootDir = server.config.root;
      const dataDir = path.join(rootDir, 'src', 'data');
      const blogDir = path.join(rootDir, 'src', 'content', 'blog');
      const projectsDir = path.join(rootDir, 'src', 'content', 'projects');
      const publicImagesDir = path.join(rootDir, 'public', 'images');
      const uploadsDir = path.join(publicImagesDir, 'uploads');
      const audioDir = path.join(rootDir, 'public', 'audio');

      // 1. Save design.json (including socials)
      server.middlewares.use('/__api/save-design', async (req, res) => {
        if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        const payload = await readJsonBody(req, res);
        if (!payload) return;

        try {
          const designPath = path.join(dataDir, 'design.json');
          const current = fs.existsSync(designPath)
            ? JSON.parse(fs.readFileSync(designPath, 'utf8'))
            : {};

          let avatarPath =
            typeof payload.avatar === 'string' && payload.avatar.startsWith('/images/')
              ? payload.avatar
              : current.avatar || '/images/avatar.jpg';
          let coverPath =
            typeof payload.coverArt === 'string' && payload.coverArt.startsWith('/images/')
              ? payload.coverArt
              : current.coverArt || '/images/desk-collage.svg';

          if (payload.avatarDataUrl) {
            const saved = await saveDataImage(payload.avatarDataUrl, 'custom-avatar', publicImagesDir, '/images');
            if (saved) {
              avatarPath = saved;
              await syncAvatarFavicon(saved, rootDir);
            }
          }
          if (payload.coverDataUrl) {
            const saved = await saveDataImage(payload.coverDataUrl, 'custom-cover', publicImagesDir, '/images');
            if (saved) coverPath = saved;
          }

          const orbInput = Array.isArray(payload.orbColors) ? payload.orbColors : [];
          const fallbackOrbs = ['#f2c68a', '#92b898', '#94aece', '#e4a286'];
          const orbColors = [0, 1, 2, 3].map((i) => cleanHex(orbInput[i], fallbackOrbs[i]));

          const w = payload.widgets && typeof payload.widgets === 'object' ? payload.widgets : {};
          const s = payload.socials && typeof payload.socials === 'object' ? payload.socials : (current.socials || {});
          const rawPlaylist = Array.isArray(payload.playlist) ? payload.playlist : [];
          const playlist = rawPlaylist
            .slice(0, 30)
            .map((t, i) => {
              const url = sanitizeUrl(t?.url);
              if (!url) return null;
              return {
                id: sanitizeSlug(t?.id, `track-${i + 1}`),
                title: String(t?.title || '').trim().slice(0, 48) || `歌曲 ${i + 1}`,
                url,
              };
            })
            .filter(Boolean);

          const sanitized = {
            preset: typeof payload.preset === 'string' ? payload.preset.slice(0, 40) : 'custom',
            nickname: typeof payload.nickname === 'string' ? payload.nickname.trim().slice(0, 32) || 'Rusu' : 'Rusu',
            greetingSub: typeof payload.greetingSub === 'string' ? payload.greetingSub.trim().slice(0, 80) : '',
            musicTitle: typeof payload.musicTitle === 'string' ? payload.musicTitle.trim().slice(0, 40) || 'Warm Piano' : 'Warm Piano',
            musicUrl: playlist.length > 0 ? playlist[0].url : sanitizeUrl(payload.musicUrl),
            playlist,
            avatar: avatarPath,
            coverArt: coverPath,
            accentColor: cleanHex(payload.accentColor, '#b85d3b'),
            bgColor: cleanHex(payload.bgColor, '#f3eee5'),
            orbColors,
            orbIntensity: Number(clamp(payload.orbIntensity, 0, 1, 0.56).toFixed(2)),
            bgPattern: ALLOWED_PATTERNS.has(payload.bgPattern) ? payload.bgPattern : 'dots',
            patternOpacity: Number(clamp(payload.patternOpacity, 0, 0.35, 0.14).toFixed(2)),
            cardRadius: Math.round(clamp(payload.cardRadius, 12, 36, 28)),
            cardOpacity: Number(clamp(payload.cardOpacity, 0.35, 0.95, 0.66).toFixed(2)),
            cardBlur: Math.round(clamp(payload.cardBlur, 0, 36, 24)),
            fontStyle: ALLOWED_FONTS.has(payload.fontStyle) ? payload.fontStyle : 'serif',
            widgets: {
              art: w.art !== false,
              latestPost: w.latestPost !== false,
              randomShare: w.randomShare !== false,
              clock: w.clock !== false,
              calendar: w.calendar !== false,
              music: w.music !== false,
              like: w.like !== false,
              social: w.social !== false,
            },
            socials: {
              github: sanitizeUrl(s.github),
              bilibili: sanitizeUrl(s.bilibili),
              xiaohongshu: sanitizeUrl(s.xiaohongshu),
              douyin: sanitizeUrl(s.douyin),
              weibo: sanitizeUrl(s.weibo),
              email: String(s.email ?? '').trim().slice(0, 120),
              wechat: String(s.wechat ?? '').trim().slice(0, 80),
            },
          };

          fs.mkdirSync(dataDir, { recursive: true });
          fs.writeFileSync(designPath, `${JSON.stringify(sanitized, null, 2)}\n`, 'utf8');
          sendJson(res, 200, { ok: true, design: sanitized });
        } catch (err) {
          sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : 'Save failed' });
        }
      });

      // 2. Upload image to public/images/uploads/
      server.middlewares.use('/__api/upload-image', async (req, res) => {
        if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        const payload = await readJsonBody(req, res);
        if (!payload) return;
        const prefix = String(payload.prefix || 'img').replace(/[^a-z0-9-]+/gi, '').slice(0, 20) || 'img';
        const url = await saveDataImage(payload.dataUrl, `${prefix}-${Date.now()}`, uploadsDir, '/images/uploads');
        if (!url) return sendJson(res, 400, { ok: false, error: '不支持的图片格式或文件过大' });
        sendJson(res, 200, { ok: true, url });
      });

      // 2b. Upload audio file to public/audio/ (raw binary up to 18MB)
      server.middlewares.use('/__api/upload-audio', (req, res) => {
        if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        const MAX_AUDIO_BYTES = 18 * 1024 * 1024;
        const ALLOWED_AUDIO_EXT = new Set(['mp3', 'm4a', 'wav', 'ogg', 'aac', 'flac', 'webm']);
        const MIME_TO_EXT = {
          'audio/mpeg': 'mp3',
          'audio/mp3': 'mp3',
          'audio/mp4': 'm4a',
          'audio/x-m4a': 'm4a',
          'audio/m4a': 'm4a',
          'audio/wav': 'wav',
          'audio/x-wav': 'wav',
          'audio/wave': 'wav',
          'audio/ogg': 'ogg',
          'audio/aac': 'aac',
          'audio/flac': 'flac',
          'audio/x-flac': 'flac',
          'audio/webm': 'webm',
        };

        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        const rawName = String(reqUrl.searchParams.get('name') || '').trim();
        let ext = path.extname(rawName).replace(/^\./, '').toLowerCase();
        if (!ALLOWED_AUDIO_EXT.has(ext)) {
          const contentType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
          ext = MIME_TO_EXT[contentType] || '';
        }
        if (!ALLOWED_AUDIO_EXT.has(ext)) {
          return sendJson(res, 400, { ok: false, error: '不支持的音频格式（支持 mp3 / m4a / wav / ogg / aac / flac / webm）' });
        }

        const chunks = [];
        let total = 0;
        let aborted = false;

        req.on('data', (chunk) => {
          total += chunk.length;
          if (total > MAX_AUDIO_BYTES) {
            aborted = true;
            sendJson(res, 413, { ok: false, error: '音频文件过大（最大 18MB）' });
            req.destroy();
            return;
          }
          chunks.push(chunk);
        });

        req.on('end', () => {
          if (aborted) return;
          try {
            const buf = Buffer.concat(chunks);
            if (buf.length === 0) {
              return sendJson(res, 400, { ok: false, error: '音频文件为空' });
            }
            fs.mkdirSync(audioDir, { recursive: true });
            const fileName = `bgm-${Date.now()}.${ext}`;
            fs.writeFileSync(path.join(audioDir, fileName), buf);
            sendJson(res, 200, { ok: true, url: `/audio/${fileName}` });
          } catch (err) {
            sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : '音频保存失败' });
          }
        });

        req.on('error', () => {
          if (!aborted) sendJson(res, 500, { ok: false, error: '读取音频失败' });
        });
      });

      // 3. Read single blog post for /write?edit=<slug>
      server.middlewares.use('/__api/post', (req, res) => {
        if (req.method !== 'GET') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        const slug = String(reqUrl.searchParams.get('slug') || '').trim();
        if (!slug || slug === '_template' || !SLUG_RE.test(slug)) {
          return sendJson(res, 400, { ok: false, error: '无效的文章标识' });
        }
        const filePath = ensureSafeFilePath(blogDir, slug);
        if (!filePath || !fs.existsSync(filePath)) {
          return sendJson(res, 404, { ok: false, error: '未找到这篇文章' });
        }
        const raw = fs.readFileSync(filePath, 'utf8');
        const parsed = parseSimpleFrontmatter(raw);
        sendJson(res, 200, { ok: true, slug, data: parsed.data, body: parsed.body.trimStart() });
      });

      // 4. Create or update blog post
      server.middlewares.use('/__api/save-post', async (req, res) => {
        if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        const payload = await readJsonBody(req, res);
        if (!payload) return;

        try {
          const title = String(payload.title ?? '').trim().slice(0, 120);
          if (!title) return sendJson(res, 400, { ok: false, error: '请填写文章标题' });

          const slug = sanitizeSlug(payload.slug, 'post');
          const origSlug = String(payload.originalSlug ?? '').trim();
          const description = String(payload.description ?? '').trim().slice(0, 260) || title;
          const dateRaw = String(payload.pubDate ?? '').trim();
          const pubDate = /^\d{4}-\d{2}-\d{2}$/.test(dateRaw)
            ? dateRaw
            : new Date().toISOString().slice(0, 10);
          const category = String(payload.category ?? '').trim().slice(0, 32) || '随笔';
          const tags = Array.isArray(payload.tags)
            ? payload.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 12)
            : [];
          const cover = sanitizeUrl(payload.cover);
          const draft = Boolean(payload.draft);
          const body = String(payload.body ?? '');

          const lines = [
            '---',
            `title: ${JSON.stringify(title)}`,
            `description: ${JSON.stringify(description)}`,
            `pubDate: ${pubDate}`,
            `category: ${JSON.stringify(category)}`,
            `tags: ${JSON.stringify(tags)}`,
          ];
          if (cover) lines.push(`cover: ${JSON.stringify(cover)}`);
          lines.push(`featured: false`);
          lines.push(`draft: ${draft ? 'true' : 'false'}`);
          lines.push('---', '', body.trim(), '');

          fs.mkdirSync(blogDir, { recursive: true });
          const targetPath = ensureSafeFilePath(blogDir, slug);
          if (!targetPath) return sendJson(res, 400, { ok: false, error: '非法路径' });

          fs.writeFileSync(targetPath, lines.join('\n'), 'utf8');

          if (origSlug && origSlug !== slug && origSlug !== '_template' && SLUG_RE.test(origSlug)) {
            const oldPath = ensureSafeFilePath(blogDir, origSlug);
            if (oldPath && fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
          }

          sendJson(res, 200, { ok: true, slug, draft });
        } catch (err) {
          sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : 'Save post failed' });
        }
      });

      // 5. Batch delete blog posts
      server.middlewares.use('/__api/delete-posts', async (req, res) => {
        if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        const payload = await readJsonBody(req, res);
        if (!payload) return;
        const slugs = Array.isArray(payload.slugs) ? payload.slugs : [];
        let deleted = 0;
        for (const rawSlug of slugs) {
          const slug = String(rawSlug || '').trim();
          if (!slug || slug === '_template' || !SLUG_RE.test(slug)) continue;
          const target = ensureSafeFilePath(blogDir, slug);
          if (target && fs.existsSync(target)) {
            fs.unlinkSync(target);
            deleted += 1;
          }
        }
        sendJson(res, 200, { ok: true, deleted });
      });

      // 6. Save project markdown
      server.middlewares.use('/__api/save-project', async (req, res) => {
        if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        const payload = await readJsonBody(req, res);
        if (!payload) return;

        try {
          const title = String(payload.title ?? '').trim().slice(0, 100);
          if (!title) return sendJson(res, 400, { ok: false, error: '请填写作品名称' });

          const slug = sanitizeSlug(payload.slug || payload.originalSlug, 'project');
          const origSlug = String(payload.originalSlug ?? '').trim();
          const summary = String(payload.summary ?? '').trim().slice(0, 260) || title;
          const year = String(payload.year ?? '').trim().slice(0, 16) || String(new Date().getFullYear());
          const category = String(payload.category ?? '').trim().slice(0, 32) || '个人项目';
          const role = String(payload.role ?? '').trim().slice(0, 60) || '独立创作';
          const stack = Array.isArray(payload.stack)
            ? payload.stack.map((t) => String(t).trim()).filter(Boolean).slice(0, 10)
            : [];
          const cover = sanitizeUrl(payload.cover) || '/images/project-1.svg';
          const link = sanitizeUrl(payload.link);
          const repo = sanitizeUrl(payload.repo);
          const order = Math.round(clamp(payload.order, 1, 999, 10));
          const body = String(payload.body ?? '').trim() || summary;

          const lines = [
            '---',
            `title: ${JSON.stringify(title)}`,
            `summary: ${JSON.stringify(summary)}`,
            `year: ${JSON.stringify(year)}`,
            `category: ${JSON.stringify(category)}`,
            `role: ${JSON.stringify(role)}`,
            `stack: ${JSON.stringify(stack)}`,
            `cover: ${JSON.stringify(cover)}`,
          ];
          if (link) lines.push(`link: ${JSON.stringify(link)}`);
          if (repo) lines.push(`repo: ${JSON.stringify(repo)}`);
          lines.push(`featured: true`);
          lines.push(`order: ${order}`);
          lines.push(`draft: false`);
          lines.push('---', '', body, '');

          fs.mkdirSync(projectsDir, { recursive: true });
          const targetPath = ensureSafeFilePath(projectsDir, slug);
          if (!targetPath) return sendJson(res, 400, { ok: false, error: '非法路径' });
          fs.writeFileSync(targetPath, lines.join('\n'), 'utf8');

          if (origSlug && origSlug !== slug && origSlug !== '_template' && SLUG_RE.test(origSlug)) {
            const oldPath = ensureSafeFilePath(projectsDir, origSlug);
            if (oldPath && fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
          }

          sendJson(res, 200, { ok: true, slug });
        } catch (err) {
          sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : 'Save project failed' });
        }
      });

      // 7. Delete project markdown
      server.middlewares.use('/__api/delete-project', async (req, res) => {
        if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        const payload = await readJsonBody(req, res);
        if (!payload) return;
        const slug = String(payload.slug || '').trim();
        if (!slug || slug === '_template' || !SLUG_RE.test(slug)) {
          return sendJson(res, 400, { ok: false, error: '无效的作品标识' });
        }
        const target = ensureSafeFilePath(projectsDir, slug);
        if (target && fs.existsSync(target)) fs.unlinkSync(target);
        sendJson(res, 200, { ok: true });
      });

      // 8. Save share.json
      server.middlewares.use('/__api/save-share', async (req, res) => {
        if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        const payload = await readJsonBody(req, res);
        if (!payload) return;
        const rawList = Array.isArray(payload.items) ? payload.items : [];
        const allowedTones = new Set(['terracotta', 'sage', 'espresso', 'amber']);
        const items = rawList
          .filter((it) => it && String(it.title || '').trim())
          .map((it, idx) => ({
            id: sanitizeSlug(it.id, `share-${idx + 1}`),
            title: String(it.title).trim().slice(0, 80),
            category: String(it.category || '效率工具').trim().slice(0, 24),
            url: sanitizeUrl(it.url) || '#',
            description: String(it.description || '').trim().slice(0, 260),
            iconText: String(it.iconText || String(it.title).trim().slice(0, 1)).trim().slice(0, 2),
            accentTone: allowedTones.has(it.accentTone) ? it.accentTone : 'terracotta',
            note: String(it.note || '').trim().slice(0, 32),
            views: Math.max(0, Math.round(Number(it.views) || 0)),
            marks: Math.max(0, Math.round(Number(it.marks) || 0)),
          }));

        fs.mkdirSync(dataDir, { recursive: true });
        fs.writeFileSync(path.join(dataDir, 'share.json'), `${JSON.stringify(items, null, 2)}\n`, 'utf8');
        sendJson(res, 200, { ok: true, items });
      });

      // 9. Save bloggers.json
      server.middlewares.use('/__api/save-bloggers', async (req, res) => {
        if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        const payload = await readJsonBody(req, res);
        if (!payload) return;
        const rawList = Array.isArray(payload.items) ? payload.items : [];
        const allowedTones = new Set(['terracotta', 'sage', 'amber', 'espresso']);
        const items = rawList
          .filter((it) => it && String(it.name || '').trim())
          .map((it) => ({
            name: String(it.name).trim().slice(0, 60),
            handle: String(it.handle || '').trim().slice(0, 80),
            url: sanitizeUrl(it.url) || '#',
            category: String(it.category || '阅读与生活').trim().slice(0, 24),
            stars: Math.round(clamp(it.stars, 1, 5, 5)),
            bio: String(it.bio || '').trim().slice(0, 240),
            monogram: String(it.monogram || String(it.name).trim().slice(0, 1)).trim().slice(0, 2),
            tone: allowedTones.has(it.tone) ? it.tone : 'sage',
          }));

        fs.mkdirSync(dataDir, { recursive: true });
        fs.writeFileSync(path.join(dataDir, 'bloggers.json'), `${JSON.stringify(items, null, 2)}\n`, 'utf8');
        sendJson(res, 200, { ok: true, items });
      });

      // 10. Save about.json
      server.middlewares.use('/__api/save-about', async (req, res) => {
        if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        const payload = await readJsonBody(req, res);
        if (!payload) return;
        const about = {
          title: String(payload.title || 'Rusu').trim().slice(0, 60) || 'Rusu',
          bio: String(payload.bio || '').trim().slice(0, 160),
          location: String(payload.location || '').trim().slice(0, 60),
          email: String(payload.email || '').trim().slice(0, 120),
          markdown: String(payload.markdown || '').trim().slice(0, 20000),
        };
        fs.mkdirSync(dataDir, { recursive: true });
        fs.writeFileSync(path.join(dataDir, 'about.json'), `${JSON.stringify(about, null, 2)}\n`, 'utf8');
        sendJson(res, 200, { ok: true, about });
      });

      // 11. Save photos.json
      server.middlewares.use('/__api/save-photos', async (req, res) => {
        if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        const payload = await readJsonBody(req, res);
        if (!payload) return;
        const rawList = Array.isArray(payload.items) ? payload.items : [];
        const items = rawList
          .map((it, idx) => {
            const url = sanitizeUrl(it?.url);
            if (!url) return null;
            const dateRaw = String(it?.date || '').trim();
            const thumbUrl = sanitizeUrl(it?.thumbUrl);
            return {
              id: sanitizeSlug(it?.id, `photo-${idx + 1}`),
              url,
              ...(thumbUrl ? { thumbUrl } : {}),
              title: String(it?.title || '').trim().slice(0, 60),
              caption: String(it?.caption || '').trim().slice(0, 200),
              date: /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) ? dateRaw : new Date().toISOString().slice(0, 10),
              location: String(it?.location || '').trim().slice(0, 48),
              category: String(it?.category || '日常').trim().slice(0, 24) || '日常',
              featured: it?.featured !== false,
            };
          })
          .filter(Boolean);
        fs.mkdirSync(dataDir, { recursive: true });
        fs.writeFileSync(path.join(dataDir, 'photos.json'), `${JSON.stringify(items, null, 2)}\n`, 'utf8');
        sendJson(res, 200, { ok: true, items });
      });
    },
  };
}
