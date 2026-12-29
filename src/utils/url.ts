/**
 * 把站点根路径（如 /blog、/images/avatar.jpg）安全地拼接上当前 base 前缀。
 * - 本地开发、Cloudflare Pages 或绑定独立域名时，BASE_URL 为 '/'，输出原路径。
 * - 部署在 GitHub Pages 子路径（如 /rusu-space/）时，自动补上 '/rusu-space'。
 */
export function withBase(path: string): string {
  if (!path) return path;
  if (
    path.startsWith('http://') ||
    path.startsWith('https://') ||
    path.startsWith('mailto:') ||
    path.startsWith('data:') ||
    path.startsWith('#')
  ) {
    return path;
  }

  const rawBase = import.meta.env.BASE_URL || '/';
  const base = rawBase.endsWith('/') ? rawBase.slice(0, -1) : rawBase;
  const normalized = path.startsWith('/') ? path : `/${path}`;

  if (!base) return normalized;
  if (normalized === base || normalized.startsWith(`${base}/`)) return normalized;
  return `${base}${normalized}`;
}

/**
 * 去掉当前 pathname 的 BASE_URL 前缀，用于导航栏高亮判断。
 */
export function stripBase(pathname: string): string {
  const rawBase = import.meta.env.BASE_URL || '/';
  const base = rawBase.endsWith('/') ? rawBase.slice(0, -1) : rawBase;
  if (base && pathname.startsWith(base)) {
    const rest = pathname.slice(base.length);
    return rest || '/';
  }
  return pathname || '/';
}
