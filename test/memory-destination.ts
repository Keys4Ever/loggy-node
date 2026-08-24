import type { LogDestination } from "../src";

export class MemoryDestination implements LogDestination {
  readonly lines: string[] = [];
  closed = false;

  write(line: string): void {
    if (this.closed) {
      throw new Error("destination is closed");
    }
    this.lines.push(line);
  }

  async flush(): Promise<void> {}

  async close(): Promise<void> {
    this.closed = true;
  }
}
