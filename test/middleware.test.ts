import { EventEmitter } from "node:events";

import type { NextFunction, Request, Response } from "express";
import { describe, expect, it } from "vitest";

import { createLogger, getLogContext } from "../src";
import { LoggyHttpMiddleware } from "../src/nest";
import { MemoryDestination } from "./memory-destination";

class MockResponse extends EventEmitter {
  statusCode = 200;
  private readonly headers = new Map<string, number | string | string[]>();

  setHeader(name: string, value: number | string | readonly string[]): this {
    this.headers.set(
      name.toLowerCase(),
      typeof value === "string" || typeof value === "number" ? value : [...value]
    );
    return this;
  }

  getHeader(name: string): number | string | string[] | undefined {
    return this.headers.get(name.toLowerCase());
  }
}

describe("LoggyHttpMiddleware", () => {
  it("propagates request_id and emits a normalized HTTP event", () => {
    const destination = new MemoryDestination();
    const logger = createLogger({ serviceName: "url-shortener", destination });
    const middleware = new LoggyHttpMiddleware(logger, {
      serviceName: "url-shortener",
      http: { enabled: true }
    });
    const request = {
      method: "GET",
      originalUrl: "/abc123?secret=value",
      path: "/abc123",
      baseUrl: "",
      route: { path: "/:shortCode" },
      headers: { "x-request-id": "req-from-nginx" }
    } as unknown as Request;
    const response = new MockResponse();

    middleware.use(request, response as unknown as Response, (() => {
      expect(getLogContext()?.attributes?.request_id).toBe("req-from-nginx");
      response.statusCode = 302;
      response.setHeader("content-length", "12");
      response.emit("finish");
    }) as NextFunction);

    expect(response.getHeader("x-request-id")).toBe("req-from-nginx");
    const event = JSON.parse(destination.lines[0]);
    expect(event.event_name).toBe("http.server.request");
    expect(event.attributes).toMatchObject({
      "http.request.method": "GET",
      "http.route": "/:shortCode",
      "url.path": "/abc123",
      "http.response.status_code": 302,
      request_id: "req-from-nginx"
    });
    expect(JSON.stringify(event)).not.toContain("secret=value");
  });
});
