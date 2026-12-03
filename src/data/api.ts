import type { Book, Change, ImportLog, Mark, Patch, Profile, Task } from '../types';

export interface Api {
  /** The signed-in person, or null. Works offline from the last visit. */
  me(): Promise<Profile | null>;
  signIn(username: string, password: string): Promise<Profile>;
  signOut(): Promise<void>;
  /** Called when the server ends the session: an account reset, or a sign-in that ran out. */
  onEnded(tell: () => void): void;
  /** False until the person replaces the password they were given. */
  ownPassword(): Promise<boolean>;
  changePassword(username: string, current: string, next: string): Promise<void>;
  saveProfile(p: { display_name: string; favorite_genre: string | null }): Promise<Profile>;

  books(since?: string): Promise<Book[]>;
  saveBook(no: number, patch: Patch): Promise<Book>;
  addBook(book: Change): Promise<Book>;
  applyImport(fileName: string, changes: Change[]): Promise<void>;
  imports(): Promise<ImportLog[]>;
  undoImport(id: number): Promise<void>;

  sellers(): Promise<Profile[]>;
  /** Everything that applies on a date: that day's items and the daily ones. Supervisors also get later dates. */
  tasks(date: string): Promise<Task[]>;
  addTask(t: Omit<Task, 'id'>): Promise<void>;
  removeTask(id: number): Promise<void>;
  marks(date: string): Promise<Mark[]>;
  setMark(taskId: number, date: string, on: boolean): Promise<void>;
}

/** An error whose message is already fit to show. */
export class Shown extends Error {}
export class Ended extends Shown { constructor() { super('انتهت الجلسة. سجّل دخولك من جديد.'); } }

export function say(e: unknown): string {
  if (e instanceof Shown) return e.message;
  if (!navigator.onLine || /fetch|network/i.test(String((e as Error)?.message))) return 'ما فيه اتصال بالإنترنت. جرّب مرة ثانية.';
  console.error(e);
  return 'صار خطأ وما انحفظ شيء. جرّب مرة ثانية.';
}

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_KEY as string | undefined;

/** Without a database: demo data on a developer's machine, and nothing at all on the published page. */
export async function connect(): Promise<Api | null> {
  if (url && key) return (await import('./supabase')).supabaseApi(url, key);
  if (import.meta.env.DEV) return (await import('./demo')).demoApi();
  return null;
}
