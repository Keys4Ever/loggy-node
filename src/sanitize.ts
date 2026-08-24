import { Buffer } from "node:buffer";

import type { LogValue, LoggerLimits } from "./types";

const DEFAULT_REDACT_KEYS = [
  "password",
  "passwd",
  "authorization",
  "proxy-authorization",
  "cookie",
  "set-cookie",
  "token",
  "access-token",
  "refresh-token",
  "api-key",
  "apikey",
  "secret",
  "client-secret",
  "private-key"
];

export interface ResolvedLimits {
  bodyBytes: number;
  stringBytes: number;
  attributeDepth: number;
  attributeCount: number;
  resourceCount: number;
  arrayItems: number;
}

export function resolveLimits(limits: LoggerLimits = {}): ResolvedLimits {
  return {
    bodyBytes: positiveInteger(limits.bodyBytes, 65_536),
    stringBytes: positiveInteger(limits.stringBytes, 65_536),
    attributeDepth: positiveInteger(limits.attributeDepth, 8),
    attributeCount: positiveInteger(limits.attributeCount, 128),
    resourceCount: positiveInteger(limits.resourceCount, 64),
    arrayItems: positiveInteger(limits.arrayItems, 256)
  };
}

export function createRedactionSet(extraKeys: string[] = []): ReadonlySet<string> {
  return new Set([...DEFAULT_REDACT_KEYS, ...extraKeys].map(normalizeSecretKey));
}

export function truncateUTF8(value: string, maximumBytes: number): string {
  if (Buffer.byteLength(value, "utf8") <= maximumBytes) {
    return value;
  }

  let truncated = Buffer.from(value, "utf8").subarray(0, maximumBytes).toString("utf8");
  while (Buffer.byteLength(truncated, "utf8") > maximumBytes) {
    truncated = truncated.slice(0, -1);
  }
  return truncated;
}

export function sanitizeRecord(
  input: Record<string, unknown> | undefined,
  limits: ResolvedLimits,
  redactKeys: ReadonlySet<string>,
  maximumEntries: number
): Record<string, LogValue> {
  if (!input) {
    return {};
  }

  const sanitized: Record<string, LogValue> = {};
  const seen = new WeakSet<object>();
  for (const [rawKey, rawValue] of Object.entries(input).slice(0, maximumEntries)) {
    if (rawValue === undefined) {
      continue;
    }
    const key = truncateUTF8(rawKey, 255);
    if (key.length === 0) {
      continue;
    }
    sanitized[key] = redactKeys.has(normalizeSecretKey(key))
      ? "[REDACTED]"
      : sanitizeValue(rawValue, limits, redactKeys, 0, seen);
  }
  return sanitized;
}

function sanitizeValue(
  value: unknown,
  limits: ResolvedLimits,
  redactKeys: ReadonlySet<string>,
  depth: number,
  seen: WeakSet<object>
): LogValue {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === "string") {
    return truncateUTF8(value, limits.stringBytes);
  }
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  if (typeof value === "symbol" || typeof value === "function") {
    return String(value);
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Buffer.isBuffer(value)) {
    return value.toString("base64");
  }
  if (depth >= limits.attributeDepth) {
    return "[Truncated]";
  }
  if (seen.has(value)) {
    return "[Circular]";
  }

  seen.add(value);
  try {
    if (value instanceof Error) {
      const serialized: Record<string, unknown> = {
        type: value.name,
        message: value.message,
        stack: value.stack ?? null
      };
      if ("cause" in value && value.cause !== undefined) {
        serialized.cause = value.cause;
      }
      for (const [key, item] of Object.entries(value)) {
        if (!(key in serialized)) {
          serialized[key] = item;
        }
      }
      return sanitizeObject(serialized, limits, redactKeys, depth, seen);
    }
    if (Array.isArray(value)) {
      return value
        .slice(0, limits.arrayItems)
        .map((item) => sanitizeValue(item, limits, redactKeys, depth + 1, seen));
    }
    return sanitizeObject(
      value as Record<string, unknown>,
      limits,
      redactKeys,
      depth,
      seen
    );
  } finally {
    seen.delete(value);
  }
}

function sanitizeObject(
  value: Record<string, unknown>,
  limits: ResolvedLimits,
  redactKeys: ReadonlySet<string>,
  depth: number,
  seen: WeakSet<object>
): Record<string, LogValue> {
  const result: Record<string, LogValue> = {};
  for (const [rawKey, item] of Object.entries(value).slice(0, limits.attributeCount)) {
    if (item === undefined) {
      continue;
    }
    const key = truncateUTF8(rawKey, 255);
    if (key.length === 0) {
      continue;
    }
    result[key] = redactKeys.has(normalizeSecretKey(key))
      ? "[REDACTED]"
      : sanitizeValue(item, limits, redactKeys, depth + 1, seen);
  }
  return result;
}

function normalizeSecretKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function positiveInteger(value: number | undefined, fallback: number): number {
  if (value === undefined) {
    return fallback;
  }
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error("logger limits must be positive integers");
  }
  return value;
}
