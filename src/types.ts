export type Role = 'supervisor' | 'seller';

export interface Profile {
  id: string;
  username: string;
  role: Role;
  display_name: string | null;
  favorite_genre: string | null;
  welcomed_at: string | null;
}

export interface Book {
  no: number;
  title: string;
  author: string | null;
  genre: string | null;
  kind: string | null;
  price: number | null;
  available: boolean;
  qty: number | null;
  slot: string | null;
  description: string | null;
  cover_url: string | null;
  isbn: string | null;
  pages: number | null;
  year: number | null;
  publisher: string | null;
  tk: string | null;
  updated_at?: string;
}

export type Patch = Partial<Omit<Book, 'no' | 'updated_at'>>;
export interface Change { no: number; patch: Patch }

export interface ImportLog {
  id: number;
  file_name: string;
  created_at: string;
  count: number;
  undone_at: string | null;
}

export interface Task {
  id: number;
  kind: 'note' | 'check';
  body: string;
  assigned_to: string | null;
  on_date: string | null;
}

export interface Mark { task_id: number; user_id: string; work_date: string; marked_at: string }

export const GENRES = [
  'روايات وقصص', 'شعر ونصوص', 'تطوير الذات وعلم النفس', 'إدارة وتسويق وإعلام',
  'فكر وثقافة', 'تعليم ولغات', 'سير ورحلات', 'فنون',
];
