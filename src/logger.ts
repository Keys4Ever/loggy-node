import { randomUUID } from "node:crypto";

import { getLogContext } from "./context";
import { createDestination } from "./destination";
import {
  createRedactionSet,
  resolveLimits,
  sanitizeRecord,
  truncateUTF8,
  type ResolvedLimits
} from "./sanitize";
import type {
  ChildBindings,
  LogDetails,
  LogDestination,
  LogEventV1,
  LoggerOptions,
  SeverityText
} from "./types";

const SEVERITIES = {
  TRACE: 1,
  DEBUG: 5,
  INFO: 9,
  WARN: 13,
  ERROR: 17,
  FATAL: 21
} as const;

const EVENT_NAME_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
const SOURCE_PATTERN = /^[a-z][a-z0-9_-]*$/;

interface Runtime {
  options: LoggerOptions;
  destination: LogDestination;
  report: (error: Error) => void;
  limits: ResolvedLimits;
  redactKeys: ReadonlySet<string>;
}

export class LoggyLogger {
  private readonly runtime: Runtime;
  private readonly bindings: ChildBindings;

  constructor(options: LoggerOptions, runtime?: Runtime, bindings: ChildBindings = {}) {
    if (!options.serviceName?.trim() || Buffer.byteLength(options.serviceName, "utf8") > 255) {
      throw new Error("serviceName is required and must be at most 255 bytes");
    }
    const source = options.source ?? "node";
    if (!SOURCE_PATTERN.test(source) || source.length > 64) {
      throw new Error("source has an invalid format");
    }
    this.runtime = runtime ?? createRuntime(options);
    this.bindings = bindings;
  }

  trace(body: string, details?: LogDetails): LogEventV1 {
    return this.emit("TRACE", body, details);
  }

  debug(body: string, details?: LogDetails): LogEventV1 {
    return this.emit("DEBUG", body, details);
  }

  info(body: string, details?: LogDetails): LogEventV1 {
    return this.emit("INFO", body, details);
  }

  warn(body: string, details?: LogDetails): LogEventV1 {
    return this.emit("WARN", body, details);
  }

  error(body: string, details?: LogDetails): LogEventV1 {
    return this.emit("ERROR", body, details);
  }

  fatal(body: string, details?: LogDetails): LogEventV1 {
    return this.emit("FATAL", body, details);
  }

  child(bindings: ChildBindings): LoggyLogger {
    return new LoggyLogger(this.runtime.options, this.runtime, {
      resource: { ...this.bindings.resource, ...bindings.resource },
      attributes: { ...this.bindings.attributes, ...bindings.attributes }
    });
  }

  async flush(): Promise<void> {
    try {
      await this.runtime.destination.flush();
    } catch (error) {
      this.runtime.report(toError(error));
    }
  }

  async close(): Promise<void> {
    try {
      await this.runtime.destination.close();
    } catch (error) {
      this.runtime.report(toError(error));
    }
  }

  private emit(severity: SeverityText, body: string, details: LogDetails = {}): LogEventV1 {
    const { options } = this.runtime;
    const { limits, redactKeys } = this.runtime;
    const context = getLogContext();

    const resource = sanitizeRecord(
      {
        "service.name": options.serviceName,
        ...(options.serviceVersion ? { "service.version": options.serviceVersion } : {}),
        ...(options.environment
          ? { "deployment.environment.name": options.environment }
          : {}),
        ...(options.instanceId ? { "service.instance.id": options.instanceId } : {}),
        ...this.bindings.resource,
        ...context?.resource,
        ...details.resource
      },
      limits,
      redactKeys,
      limits.resourceCount
    );
    resource["service.name"] = options.serviceName;

    const attributes = sanitizeRecord(
      {
        ...options.baseAttributes,
        ...this.bindings.attributes,
        ...context?.attributes,
        ...details.attributes,
        ...(details.error === undefined ? {} : { error: details.error })
      },
      limits,
      redactKeys,
      limits.attributeCount
    );

    const event: LogEventV1 = {
      schema_version: 1,
      event_id: (options.generateId ?? randomUUID)(),
      timestamp: (options.clock ?? (() => new Date()))().toISOString(),
      severity_text: severity,
      severity_number: SEVERITIES[severity],
      body: normalizeBody(body, limits.bodyBytes),
      source: options.source ?? "node",
      resource,
      attributes
    };

    if (details.eventName) {
      if (EVENT_NAME_PATTERN.test(details.eventName) && details.eventName.length <= 255) {
        event.event_name = details.eventName;
      } else {
        this.runtime.report(new Error(`invalid eventName: ${details.eventName}`));
      }
    }
    if (details.traceId) {
      if (/^[0-9a-f]{32}$/.test(details.traceId)) {
        event.trace_id = details.traceId;
      } else {
        this.runtime.report(new Error("traceId must be 32 lowercase hexadecimal characters"));
      }
    }
    if (details.spanId) {
      if (/^[0-9a-f]{16}$/.test(details.spanId)) {
        event.span_id = details.spanId;
      } else {
        this.runtime.report(new Error("spanId must be 16 lowercase hexadecimal characters"));
      }
    }

    try {
      this.runtime.destination.write(`${JSON.stringify(event)}\n`);
    } catch (error) {
      this.runtime.report(toError(error));
    }
    return event;
  }
}

export function createLogger(options: LoggerOptions): LoggyLogger {
  return new LoggyLogger(options);
}

function createRuntime(options: LoggerOptions): Runtime {
  const report = (error: Error): void => {
    if (options.onError) {
      try {
        options.onError(error);
      } catch {
        // Observability failures must not escape into the application.
      }
      return;
    }
    try {
      process.stderr.write(`[loggy-logs] ${error.message}\n`);
    } catch {
      // Deliberately ignored: logging must remain best effort.
    }
  };
  return {
    options,
    destination: createDestination(options, report),
    report,
    limits: resolveLimits(options.limits),
    redactKeys: createRedactionSet(options.redactKeys)
  };
}

function normalizeBody(body: string, maximumBytes: number): string {
  const value = typeof body === "string" ? body : String(body ?? "");
  return truncateUTF8(value.length > 0 ? value : "(empty log message)", maximumBytes);
}

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}
