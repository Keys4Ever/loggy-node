import { Inject, Injectable, type NestMiddleware } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import type { NextFunction, Request, Response } from "express";

import { runWithLogContext } from "../context";
import type { LoggyLogger as CoreLogger } from "../logger";
import type { LogDetails } from "../types";
import { LOGGY_LOGGER, LOGGY_NEST_OPTIONS, type LoggyNestOptions } from "./tokens";

@Injectable()
export class LoggyHttpMiddleware implements NestMiddleware {
  constructor(
    @Inject(LOGGY_LOGGER) private readonly logger: CoreLogger,
    @Inject(LOGGY_NEST_OPTIONS) private readonly options: LoggyNestOptions
  ) {}

  use(request: Request, response: Response, next: NextFunction): void {
    const headerName = this.options.http?.requestIdHeader ?? "x-request-id";
    const requestId = requestHeader(request, headerName) ?? randomUUID();
    const startedAt = performance.now();
    response.setHeader(headerName, requestId);

    runWithLogContext({ attributes: { request_id: requestId } }, () => {
      response.once("finish", () => {
        const details: LogDetails = {
          eventName: "http.server.request",
          attributes: {
            "http.request.method": request.method,
            "http.route": routeTemplate(request),
            "url.path": request.path || pathWithoutQuery(request.originalUrl),
            "http.response.status_code": response.statusCode,
            "http.response.body.size": numericHeader(response.getHeader("content-length")),
            duration_ms: Number((performance.now() - startedAt).toFixed(3)),
            request_id: requestId
          }
        };
        if (response.statusCode >= 500) {
          this.logger.error("HTTP request completed", details);
        } else if (response.statusCode >= 400) {
          this.logger.warn("HTTP request completed", details);
        } else {
          this.logger.info("HTTP request completed", details);
        }
      });
      next();
    });
  }
}

function requestHeader(request: Request, name: string): string | undefined {
  const value = request.headers[name.toLowerCase()];
  if (Array.isArray(value)) {
    return value[0]?.trim() || undefined;
  }
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function routeTemplate(request: Request): string | undefined {
  const route = request.route as { path?: unknown } | undefined;
  if (typeof route?.path !== "string") {
    return undefined;
  }
  return `${request.baseUrl ?? ""}${route.path}` || undefined;
}

function pathWithoutQuery(value: string): string {
  return value.split("?", 1)[0] || "/";
}

function numericHeader(value: number | string | string[] | undefined): number | undefined {
  const candidate = Array.isArray(value) ? value[0] : value;
  const parsed = Number(candidate);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}
