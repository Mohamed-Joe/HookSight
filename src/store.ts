import { readFileSync, writeFileSync } from 'node:fs';
import type { CapturedRequest } from './types.js';

type Listener = () => void;

/** Keeps the newest requests in memory and, if a file is given, on disk. */
export class Store {
  private items: CapturedRequest[] = [];
  private listeners = new Set<Listener>();

  constructor(private max = 200, private file?: string) {
    if (!file) return;
    try {
      this.items = JSON.parse(readFileSync(file, 'utf8')).slice(0, max);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw new Error(`Cannot read ${file}: ${(error as Error).message}`);
      }
    }
    try {
      this.write();
    } catch (error) {
      throw new Error(`Cannot write ${file}: ${(error as Error).message}`);
    }
  }

  private write(): void {
    if (this.file) writeFileSync(this.file, JSON.stringify(this.items), { mode: 0o600 });
  }

  list(): CapturedRequest[] { return this.items; }
  get(id: string): CapturedRequest | undefined { return this.items.find((r) => r.id === id); }

  add(request: CapturedRequest): void {
    this.items.unshift(request);
    this.items.length = Math.min(this.items.length, this.max);
    this.changed();
  }

  remove(id: string): boolean {
    const before = this.items.length;
    this.items = this.items.filter((r) => r.id !== id);
    if (this.items.length === before) return false;
    this.changed();
    return true;
  }

  clear(): void { this.items = []; this.changed(); }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private changed(): void {
    this.write();
    for (const listener of this.listeners) listener();
  }
}
