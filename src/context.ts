import { AsyncLocalStorage } from "node:async_hooks";

import type { LogContext } from "./types";

const storage = new AsyncLocalStorage<LogContext>();

export function runWithLogContext<T>(context: LogContext, callback: () => T): T {
  return storage.run(context, callback);
}

export function getLogContext(): LogContext | undefined {
  return storage.getStore();
}
