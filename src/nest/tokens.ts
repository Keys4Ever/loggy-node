import type { LoggerOptions } from "../types";

export const LOGGY_LOGGER = Symbol("LOGGY_LOGGER");
export const LOGGY_NEST_OPTIONS = Symbol("LOGGY_NEST_OPTIONS");

export interface LoggyNestOptions extends LoggerOptions {
  global?: boolean;
  http?: {
    enabled?: boolean;
    requestIdHeader?: string;
  };
}
