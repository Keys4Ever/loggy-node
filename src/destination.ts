import { createWriteStream, type WriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import { dirname } from "node:path";
import { once } from "node:events";

import type {
  FileDestinationConfig,
  LogDestination,
  LoggerOptions
} from "./types";

export function createDestination(
  options: LoggerOptions,
  report: (error: Error) => void
): LogDestination {
  const configured = options.destination;
  if (configured && "write" in configured) {
    return configured;
  }
  if (configured?.type === "file") {
    return new RotatingFileDestination(configured, report);
  }
  return new StreamDestination(process.stdout, report);
}

export class StreamDestination implements LogDestination {
  constructor(
    private readonly stream: NodeJS.WritableStream,
    private readonly onError?: (error: Error) => void
  ) {}

  write(line: string): void {
    try {
      this.stream.write(line);
    } catch (error) {
      this.report(error);
    }
  }

  async flush(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.stream.write("", (error?: Error | null) => (error ? reject(error) : resolve()));
    }).catch((error: unknown) => this.report(error));
  }

  async close(): Promise<void> {
    await this.flush();
  }

  private report(error: unknown): void {
    this.onError?.(toError(error));
  }
}

export class RotatingFileDestination implements LogDestination {
  private readonly path: string;
  private readonly maxBytes: number;
  private readonly maxFiles: number;
  private stream?: WriteStream;
  private currentBytes = 0;
  private closed = false;
  private queue: Promise<void>;

  constructor(config: FileDestinationConfig, private readonly onError?: (error: Error) => void) {
    if (!config.path.trim()) {
      throw new Error("file destination path is required");
    }
    this.path = config.path;
    this.maxBytes = positiveInteger(config.maxBytes, 100 * 1024 * 1024);
    this.maxFiles = positiveInteger(config.maxFiles, 5);
    this.queue = this.initialize().catch((error: unknown) => this.report(error));
  }

  write(line: string): void {
    if (this.closed) {
      this.report(new Error("cannot write to a closed log destination"));
      return;
    }
    this.queue = this.queue
      .then(() => this.writeLine(line))
      .catch((error: unknown) => this.report(error));
  }

  async flush(): Promise<void> {
    await this.queue;
  }

  async close(): Promise<void> {
    if (this.closed) {
      await this.queue;
      return;
    }
    this.closed = true;
    await this.queue;
    await this.endStream();
  }

  private async initialize(): Promise<void> {
    await mkdir(dirname(this.path), { recursive: true });
    try {
      this.currentBytes = (await stat(this.path)).size;
    } catch (error) {
      if (!isMissing(error)) {
        throw error;
      }
    }
    await this.openStream();
  }

  private async writeLine(line: string): Promise<void> {
    const bytes = Buffer.byteLength(line, "utf8");
    if (this.currentBytes > 0 && this.currentBytes + bytes > this.maxBytes) {
      await this.rotate();
    }
    if (!this.stream) {
      await this.openStream();
    }
    const stream = this.stream;
    await new Promise<void>((resolve, reject) => {
      stream!.write(line, "utf8", (error) => (error ? reject(error) : resolve()));
    });
    this.currentBytes += bytes;
  }

  private async rotate(): Promise<void> {
    await this.endStream();
    await rm(`${this.path}.${this.maxFiles}`, { force: true });
    for (let index = this.maxFiles - 1; index >= 1; index -= 1) {
      try {
        await rename(`${this.path}.${index}`, `${this.path}.${index + 1}`);
      } catch (error) {
        if (!isMissing(error)) {
          throw error;
        }
      }
    }
    try {
      await rename(this.path, `${this.path}.1`);
    } catch (error) {
      if (!isMissing(error)) {
        throw error;
      }
    }
    this.currentBytes = 0;
    await this.openStream();
  }

  private async openStream(): Promise<void> {
    this.stream = createWriteStream(this.path, { flags: "a", encoding: "utf8" });
    await once(this.stream, "open");
  }

  private async endStream(): Promise<void> {
    const stream = this.stream;
    this.stream = undefined;
    if (!stream) {
      return;
    }
    await new Promise<void>((resolve, reject) => {
      stream.end((error?: Error | null) => (error ? reject(error) : resolve()));
    });
  }

  private report(error: unknown): void {
    this.onError?.(toError(error));
  }
}

function positiveInteger(value: number | undefined, fallback: number): number {
  if (value === undefined) {
    return fallback;
  }
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error("file rotation limits must be positive integers");
  }
  return value;
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}
