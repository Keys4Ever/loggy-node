import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { createLogger } from "../src";

describe("RotatingFileDestination", () => {
  it("writes asynchronously, flushes and rotates JSONL files", async () => {
    const directory = await mkdtemp(join(tmpdir(), "loggy-node-"));
    const path = join(directory, "app.jsonl");
    try {
      const logger = createLogger({
        serviceName: "test-service",
        destination: { type: "file", path, maxBytes: 350, maxFiles: 2 }
      });

      logger.info("first event", { attributes: { payload: "x".repeat(100) } });
      logger.info("second event", { attributes: { payload: "y".repeat(100) } });
      await logger.close();

      const current = await readFile(path, "utf8");
      const rotated = await readFile(`${path}.1`, "utf8");
      expect(current.trim().split("\n")).toHaveLength(1);
      expect(rotated.trim().split("\n")).toHaveLength(1);
      expect(JSON.parse(current).schema_version).toBe(1);
      expect(JSON.parse(rotated).schema_version).toBe(1);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
