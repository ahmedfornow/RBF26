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
  /** From the booth packing list. Absent until the database has had `2_packing_list.sql`. */
  carton?: string | null;
  warehouse_qty?: number | null;
  parcel?: string | null;
  /** False hides a book from sellers without losing anything about it. */
  listed?: boolean;
  /** The copies on the table ran out, so its place stands empty (there may be more in the warehouse).
   *  Absent until the database has had `3_finished.sql`. */
  finished?: boolean | null;
  updated_at?: string;
}

export const shown = (b: Book) => b.listed !== false;
export const hasPacking = (books: Book[]) => books.length === 0 || books[0].listed !== undefined;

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
