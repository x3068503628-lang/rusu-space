/**
 * 格式化中文日期（例如：2026年12月29日）
 */
export function formatDateLong(date: Date): string {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  return `${year}年${month}月${day}日`;
}

/**
 * 格式化刊期式短日期（例如：2026.12.29）
 */
export function formatDateDot(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}.${month}.${day}`;
}

/**
 * 统计中英文混排文章的字数与预计阅读时间
 */
export function getReadingStats(rawBody: string | undefined): {
  words: number;
  minutes: number;
} {
  const body = (rawBody ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/[#>*_\[\]()!-]/g, ' ')
    .trim();

  const cjkChars = (body.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) ?? []).length;
  const latinWords = body
    .replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, ' ')
    .split(/\s+/)
    .filter((word) => /[a-zA-Z0-9]/.test(word)).length;

  const words = cjkChars + latinWords;
  const minutes = Math.max(1, Math.ceil(cjkChars / 320 + latinWords / 200));

  return { words, minutes };
}
