import {
  Inject,
  MiddlewareConsumer,
  Module,
  RequestMethod,
  type DynamicModule,
  type NestModule
} from "@nestjs/common";

import { createLogger } from "../logger";
import { LoggyNestLogger } from "./logger";
import { LoggyHttpMiddleware } from "./middleware";
import { LOGGY_LOGGER, LOGGY_NEST_OPTIONS, type LoggyNestOptions } from "./tokens";

@Module({})
export class LoggyLogsModule implements NestModule {
  constructor(@Inject(LOGGY_NEST_OPTIONS) private readonly options: LoggyNestOptions) {}

  static forRoot(options: LoggyNestOptions): DynamicModule {
    return {
      module: LoggyLogsModule,
      global: options.global ?? true,
      providers: [
        { provide: LOGGY_NEST_OPTIONS, useValue: options },
        { provide: LOGGY_LOGGER, useFactory: () => createLogger(options) },
        LoggyNestLogger,
        LoggyHttpMiddleware
      ],
      exports: [LOGGY_LOGGER, LoggyNestLogger]
    };
  }

  configure(consumer: MiddlewareConsumer): void {
    if (this.options.http?.enabled === false) {
      return;
    }
    consumer
      .apply(LoggyHttpMiddleware)
      .forRoutes({ path: "*", method: RequestMethod.ALL });
  }
}
