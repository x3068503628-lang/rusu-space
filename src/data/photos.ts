import photosData from './photos.json';

export interface PhotoItem {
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

export const PHOTOS: PhotoItem[] = photosData as PhotoItem[];
