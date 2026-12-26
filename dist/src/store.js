import { readFileSync, writeFileSync } from 'node:fs';
/** Keeps the newest requests in memory and, if a file is given, on disk. */
export class Store {
    max;
    file;
    items = [];
    listeners = new Set();
    constructor(max = 200, file) {
        this.max = max;
        this.file = file;
        if (!file)
            return;
        try {
            this.items = JSON.parse(readFileSync(file, 'utf8')).slice(0, max);
        }
        catch (error) {
            if (error.code !== 'ENOENT') {
                throw new Error(`Cannot read ${file}: ${error.message}`);
            }
        }
        try {
            this.write();
        }
        catch (error) {
            throw new Error(`Cannot write ${file}: ${error.message}`);
        }
    }
    write() {
        if (this.file)
            writeFileSync(this.file, JSON.stringify(this.items), { mode: 0o600 });
    }
    list() { return this.items; }
    get(id) { return this.items.find((r) => r.id === id); }
    add(request) {
        this.items.unshift(request);
        this.items.length = Math.min(this.items.length, this.max);
        this.changed();
    }
    remove(id) {
        const before = this.items.length;
        this.items = this.items.filter((r) => r.id !== id);
        if (this.items.length === before)
            return false;
        this.changed();
        return true;
    }
    clear() { this.items = []; this.changed(); }
    subscribe(listener) {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }
    changed() {
        this.write();
        for (const listener of this.listeners)
            listener();
    }
}
