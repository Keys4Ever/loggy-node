export type SeverityText = "TRACE" | "DEBUG" | "INFO" | "WARN" | "ERROR" | "FATAL";

export type LogValue =
  | null
  | string
  | number
  | boolean
  | LogValue[]
  | { [key: string]: LogValue };

export interface LogEventV1 {
  schema_version: 1;
  event_id: string;
  timestamp: string;
  severity_text: SeverityText;
  severity_number: 1 | 5 | 9 | 13 | 17 | 21;
  body: string;
  event_name?: string;
  source: string;
  resource: Record<string, LogValue>;
  attributes: Record<string, LogValue>;
  trace_id?: string;
  span_id?: string;
}

export interface LogDetails {
  eventName?: string;
  resource?: Record<string, unknown>;
  attributes?: Record<string, unknown>;
  error?: unknown;
  traceId?: string;
  spanId?: string;
}

export interface ChildBindings {
  resource?: Record<string, unknown>;
  attributes?: Record<string, unknown>;
}

export interface LogContext extends ChildBindings {}

export interface LogDestination {
  write(line: string): void;
  flush(): Promise<void>;
  close(): Promise<void>;
}

export interface StdoutDestinationConfig {
  type: "stdout";
}

export interface FileDestinationConfig {
  type: "file";
  path: string;
  maxBytes?: number;
  maxFiles?: number;
}

export interface LoggerLimits {
  bodyBytes?: number;
  stringBytes?: number;
  attributeDepth?: number;
  attributeCount?: number;
  resourceCount?: number;
  arrayItems?: number;
}

export interface LoggerOptions {
  serviceName: string;
  serviceVersion?: string;
  environment?: string;
  instanceId?: string;
  source?: string;
  destination?: LogDestination | StdoutDestinationConfig | FileDestinationConfig;
  baseAttributes?: Record<string, unknown>;
  redactKeys?: string[];
  limits?: LoggerLimits;
  onError?: (error: Error) => void;
  clock?: () => Date;
  generateId?: () => string;
}
