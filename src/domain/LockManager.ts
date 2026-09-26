export class LockManager {
  private unlockedAt: number | null = null;

  constructor(
    private readonly timeoutMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  unlock(): void {
    this.unlockedAt = this.now();
  }

  lock(): void {
    this.unlockedAt = null;
  }

  isLocked(): boolean {
    if (this.unlockedAt === null) return true;
    if (this.now() - this.unlockedAt >= this.timeoutMs) {
      this.lock();
    }
    return this.unlockedAt === null;
  }

  touch(): void {
    if (!this.isLocked()) this.unlockedAt = this.now();
  }
}
