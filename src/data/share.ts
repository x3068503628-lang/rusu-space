import shareData from './share.json';

export interface ShareItem {
  id: string;
  title: string;
  category: string;
  url: string;
  description: string;
  iconText: string;
  accentTone: 'terracotta' | 'sage' | 'espresso' | 'amber';
  note: string;
  views: number;
  marks: number;
}

export const SHARE_ITEMS: ShareItem[] = shareData as ShareItem[];
