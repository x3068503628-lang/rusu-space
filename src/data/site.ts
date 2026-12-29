/**
 * 网站全局配置文件
 * 以后想填写个人简介、邮箱、社交链接、此刻动态、经历与技能，直接改这里即可。
 */

export type NavIconKey = 'blog' | 'projects' | 'photos' | 'about' | 'share' | 'bloggers';

export interface NavItem {
  label: string;
  href: string;
  icon: NavIconKey;
}

export interface NowItem {
  tag: string;
  text: string;
}

export interface TimelineItem {
  period: string;
  title: string;
  org: string;
  description: string;
}

export interface SkillGroup {
  group: string;
  items: string[];
}

export const SITE = {
  // 基础身份
  title: 'Rusu',
  englishTitle: 'SPACE',
  siteBadge: '',
  tagline: '',
  description: 'Rusu 的个人空间。',

  // 作者信息（其余留空，随时补充）
  author: 'Rusu',
  authorEn: 'Rusu',
  role: '',
  location: '',
  email: '',
  github: '',

  // 桌面环境音标题
  musicTitle: 'Warm Piano',

  // 导航菜单
  nav: [
    { label: '近期文章', href: '/blog', icon: 'blog' },
    { label: '我的作品', href: '/projects', icon: 'projects' },
    { label: '照片集', href: '/photos', icon: 'photos' },
    { label: '关于网站', href: '/about', icon: 'about' },
    { label: '推荐分享', href: '/share', icon: 'share' },
    { label: '阅读友链', href: '/bloggers', icon: 'bloggers' },
  ] as NavItem[],

  // 以下均先留空，需要时按格式填写即可自动展示
  nowUpdated: '',
  now: [] as NowItem[],
  timeline: [] as TimelineItem[],
  skills: [] as SkillGroup[],
};
