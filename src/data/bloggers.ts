import bloggersData from './bloggers.json';

export interface BloggerItem {
  name: string;
  handle: string;
  url: string;
  category: string;
  stars: number;
  bio: string;
  monogram: string;
  tone: 'terracotta' | 'sage' | 'amber' | 'espresso';
}

export const BLOGGERS: BloggerItem[] = bloggersData as BloggerItem[];
