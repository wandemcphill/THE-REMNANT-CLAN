/** Minimal typed event emitter (replaces the studio zip's `eventemitter3` dependency). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export class Emitter<Events extends { [K in keyof Events]: (...args: any[]) => void }> {
  private listeners: { [K in keyof Events]?: Array<Events[K]> } = {};

  public on<K extends keyof Events>(event: K, fn: Events[K]): this {
    (this.listeners[event] ??= []).push(fn);
    return this;
  }

  public off<K extends keyof Events>(event: K, fn: Events[K]): this {
    const list = this.listeners[event];
    if (list) this.listeners[event] = list.filter((l) => l !== fn);
    return this;
  }

  public emit<K extends keyof Events>(event: K, ...args: Parameters<Events[K]>): void {
    for (const fn of [...(this.listeners[event] ?? [])]) {
      fn(...args);
    }
  }

  public removeAllListeners(): this {
    this.listeners = {};
    return this;
  }
}
