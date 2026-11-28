import { expect, test } from "vitest";

test("core module loads", async () => {
	await expect(import("../src/index.js")).resolves.toBeDefined();
});
