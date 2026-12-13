export class TtlCache<T> {
  private entries = new Map<string, { value: T; expires: number }>();
  private nextExpiry = Infinity;
  constructor(private limit: number, private ttlMs: number) {}

  delete(key: string): void { this.entries.delete(key); }

  get(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expires <= Date.now()) { this.entries.delete(key); return undefined; }
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T, ttlMs = this.ttlMs): void {
    this.entries.delete(key);
    const now = Date.now();
    const expires = now + Math.max(1, Math.min(ttlMs, this.ttlMs));
    if (now >= this.nextExpiry) {
      this.nextExpiry = Infinity;
      for (const [id, entry] of this.entries) {
        if (entry.expires <= now) this.entries.delete(id);
        else this.nextExpiry = Math.min(this.nextExpiry, entry.expires);
      }
    }
    this.entries.set(key, { value, expires });
    this.nextExpiry = Math.min(this.nextExpiry, expires);
    while (this.entries.size > this.limit) this.entries.delete(this.entries.keys().next().value!);
  }
}
