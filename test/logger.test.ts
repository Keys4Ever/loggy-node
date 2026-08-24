import { access, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { describe, expect, it } from "vitest";

import { createLogger, runWithLogContext, type LogEventV1 } from "../src";
import { MemoryDestination } from "./memory-destination";

const schema = JSON.parse(
  await readFile(fileURLToPath(new URL("./contracts/log-event-v1.schema.json", import.meta.url)), "utf8")
);
const ajv = new Ajv2020({ allErrors: true, strict: true });
addFormats(ajv);
const validate = ajv.compile<LogEventV1>(schema);

function loggerWith(destination: MemoryDestination, onError?: (error: Error) => void) {
  return createLogger({
    serviceName: "url-shortener",
    serviceVersion: "1.0.0",
    environment: "test",
    destination,
    onError,
    clock: () => new Date("2026-08-23T12:00:00.000Z"),
    generateId: () => "0d8734e8-8812-43cc-bd4a-bf65e794f987"
  });
}

describe("LoggyLogger", () => {
  it("keeps its pinned contract synchronized with loggy-stack when available", async () => {
    const canonicalPath = resolve(process.cwd(), "../loggy-stack/schemas/log-event-v1.schema.json");
    try {
      await access(canonicalPath);
    } catch {
      return;
    }
    const canonical = JSON.parse(await readFile(canonicalPath, "utf8"));
    expect(schema).toEqual(canonical);
  });

  it("emits a LogEventV1 JSONL line", () => {
    const destination = new MemoryDestination();
    const logger = loggerWith(destination);

    const event = logger.info("Short URL redirected", {
      eventName: "url.redirected",
      attributes: {
        short_code: "abc123",
        "http.response.status_code": 302
      }
    });

    expect(destination.lines).toHaveLength(1);
    expect(destination.lines[0].endsWith("\n")).toBe(true);
    expect(JSON.parse(destination.lines[0])).toEqual(event);
    expect(validate(event), ajv.errorsText(validate.errors)).toBe(true);
    expect(event.severity_number).toBe(9);
  });

  it("merges child and asynchronous request context", async () => {
    const destination = new MemoryDestination();
    const logger = loggerWith(destination).child({
      attributes: { component: "redirect" },
      resource: { "service.instance.id": "backend-1" }
    });

    const event = await runWithLogContext(
      { attributes: { request_id: "req-123" } },
      async () => logger.warn("Redirect was slow", { attributes: { duration_ms: 250 } })
    );

    expect(event.attributes).toMatchObject({
      component: "redirect",
      request_id: "req-123",
      duration_ms: 250
    });
    expect(event.resource["service.instance.id"]).toBe("backend-1");
    expect(validate(event), ajv.errorsText(validate.errors)).toBe(true);
  });

  it("redacts secrets and serializes errors, causes and circular values", () => {
    const destination = new MemoryDestination();
    const logger = loggerWith(destination);
    const cause = new Error("socket closed");
    const error = new Error("Redis failed", { cause }) as Error & { authorization?: string };
    error.authorization = "Bearer do-not-log";
    const circular: Record<string, unknown> = {};
    circular.self = circular;

    const event = logger.error("Redis connection failed", {
      error,
      attributes: {
        password: "do-not-log",
        nested: { api_key: "do-not-log" },
        circular
      }
    });

    expect(event.attributes.password).toBe("[REDACTED]");
    expect(JSON.stringify(event.attributes)).not.toContain("do-not-log");
    expect(JSON.stringify(event)).not.toContain("Bearer do-not-log");
    expect(JSON.stringify(event)).toContain("[Circular]");
    expect(JSON.stringify(event)).toContain("socket closed");
    expect(validate(event), ajv.errorsText(validate.errors)).toBe(true);
  });

  it("omits invalid optional identifiers without breaking the application", () => {
    const destination = new MemoryDestination();
    const errors: Error[] = [];
    const logger = loggerWith(destination, (error) => errors.push(error));

    const event = logger.info("Still valid", {
      eventName: "Invalid name",
      traceId: "bad",
      spanId: "also-bad"
    });

    expect(event.event_name).toBeUndefined();
    expect(event.trace_id).toBeUndefined();
    expect(event.span_id).toBeUndefined();
    expect(errors).toHaveLength(3);
    expect(validate(event), ajv.errorsText(validate.errors)).toBe(true);
  });

  it("does not allow call-site resource data to replace service.name", () => {
    const destination = new MemoryDestination();
    const logger = loggerWith(destination);

    const event = logger.info("Service remains authoritative", {
      resource: { "service.name": "spoofed" }
    });

    expect(event.resource["service.name"]).toBe("url-shortener");
    expect(validate(event), ajv.errorsText(validate.errors)).toBe(true);
  });
});
