import { Inject, Injectable, type LoggerService, type OnApplicationShutdown } from "@nestjs/common";

import type { LoggyLogger as CoreLogger } from "../logger";
import { LOGGY_LOGGER } from "./tokens";

@Injectable()
export class LoggyNestLogger implements LoggerService, OnApplicationShutdown {
  constructor(@Inject(LOGGY_LOGGER) private readonly logger: CoreLogger) {}

  log(message: unknown, ...optionalParams: unknown[]): void {
    this.logger.info(messageText(message), nestDetails(optionalParams));
  }

  error(message: unknown, ...optionalParams: unknown[]): void {
    const { context, stack, parameters, suppliedError } = errorParameters(optionalParams);
    const error = message instanceof Error ? message : suppliedError ?? errorFrom(message, stack);
    this.logger.error(messageText(message), {
      attributes: nestAttributes(context, parameters),
      error
    });
  }

  warn(message: unknown, ...optionalParams: unknown[]): void {
    this.logger.warn(messageText(message), nestDetails(optionalParams));
  }

  debug(message: unknown, ...optionalParams: unknown[]): void {
    this.logger.debug(messageText(message), nestDetails(optionalParams));
  }

  verbose(message: unknown, ...optionalParams: unknown[]): void {
    this.logger.trace(messageText(message), nestDetails(optionalParams));
  }

  fatal(message: unknown, ...optionalParams: unknown[]): void {
    const { context, stack, parameters, suppliedError } = errorParameters(optionalParams);
    const error = message instanceof Error ? message : suppliedError ?? errorFrom(message, stack);
    this.logger.fatal(messageText(message), {
      attributes: nestAttributes(context, parameters),
      error
    });
  }

  async flush(): Promise<void> {
    await this.logger.flush();
  }

  async onApplicationShutdown(): Promise<void> {
    await this.logger.close();
  }
}

function nestDetails(optionalParams: unknown[]): {
  attributes?: Record<string, unknown>;
} {
  const context = lastString(optionalParams);
  const parameters = context ? optionalParams.slice(0, -1) : optionalParams;
  const attributes = nestAttributes(context, parameters);
  return attributes ? { attributes } : {};
}

function errorParameters(optionalParams: unknown[]): {
  context?: string;
  stack?: string;
  suppliedError?: Error;
  parameters: unknown[];
} {
  const strings = optionalParams.filter((value): value is string => typeof value === "string");
  const suppliedError = optionalParams.find((value): value is Error => value instanceof Error);
  if (strings.length >= 2) {
    return { stack: strings[0], context: strings.at(-1), suppliedError, parameters: without(optionalParams, strings[0], strings.at(-1), suppliedError) };
  }
  if (strings.length === 1 && looksLikeStack(strings[0])) {
    return { stack: strings[0], suppliedError, parameters: without(optionalParams, strings[0], suppliedError) };
  }
  return { context: strings[0], suppliedError, parameters: without(optionalParams, strings[0], suppliedError) };
}

function nestAttributes(context: string | undefined, parameters: unknown[]): Record<string, unknown> | undefined {
  if (!context && parameters.length === 0) {
    return undefined;
  }
  return {
    ...(context ? { "nest.context": context } : {}),
    ...(parameters.length === 0
      ? {}
      : { "nest.parameters": parameters.length === 1 ? parameters[0] : parameters })
  };
}

function without(values: unknown[], ...excluded: unknown[]): unknown[] {
  return values.filter((value) => !excluded.includes(value));
}

function lastString(values: unknown[]): string | undefined {
  for (let index = values.length - 1; index >= 0; index -= 1) {
    const value = values[index];
    if (typeof value === "string") {
      return value;
    }
  }
  return undefined;
}

function looksLikeStack(value: string): boolean {
  return value.includes("\n    at ") || value.startsWith("Error:");
}

function errorFrom(message: unknown, stack?: string): Error {
  const error = new Error(messageText(message));
  if (stack) {
    error.stack = stack;
  }
  return error;
}

function messageText(message: unknown): string {
  if (message instanceof Error) {
    return message.message || message.name;
  }
  if (typeof message === "string") {
    return message;
  }
  try {
    return JSON.stringify(message);
  } catch {
    return String(message);
  }
}
