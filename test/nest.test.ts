import { LoggyNestLogger } from "../src/nest";
import { createLogger } from "../src";
import { MemoryDestination } from "./memory-destination";
import { describe, expect, it } from "vitest";

describe("LoggyNestLogger", () => {
  it("maps Nest levels and context onto LogEventV1", () => {
    const destination = new MemoryDestination();
    const core = createLogger({ serviceName: "url-shortener", destination });
    const logger = new LoggyNestLogger(core);

    logger.log("Application started", { port: 3000 }, "NestApplication");
    logger.error("Redis failed", new Error("Connection refused"), "RedisService");

    const info = JSON.parse(destination.lines[0]);
    const error = JSON.parse(destination.lines[1]);
    expect(info.severity_text).toBe("INFO");
    expect(info.attributes["nest.context"]).toBe("NestApplication");
    expect(info.attributes["nest.parameters"]).toEqual({ port: 3000 });
    expect(error.severity_text).toBe("ERROR");
    expect(error.attributes["nest.context"]).toBe("RedisService");
    expect(error.attributes.error.message).toBe("Connection refused");
  });
});
