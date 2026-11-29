import { execFile } from "node:child_process";
import {
	chmod,
	mkdir,
	mkdtemp,
	readFile,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, expect, test } from "vitest";
import { Recorder, readEvents } from "../src/index.js";

const roots: string[] = [];
async function root() {
	const dir = await mkdtemp(join(tmpdir(), "blackbox-recorder-"));
	roots.push(dir);
	return dir;
}
afterEach(async () => {
	await Promise.all(
		roots.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
	);
});
const event = (seq = 0, body: unknown = "hello") => ({
	v: 1,
	runId: "run-1",
	seq,
	ts: "2026-11-28T00:00:00Z",
	durationMs: 1,
	request: { method: "POST", path: "/mcp", headers: {}, body },
	response: { status: 200, headers: {} },
	rpc: { era: "unknown" },
});

test("serializes 1000 concurrent appends and drains on close", async () => {
	const dir = join(await root(), "events");
	const recorder = new Recorder(dir, "run-1");
	const pending = Array.from({ length: 1000 }, (_, i) =>
		recorder.append(event(i)),
	);
	await recorder.close();
	expect((await Promise.all(pending)).every((r) => r.ok)).toBe(true);
	const file = join(dir, "run-1.jsonl");
	const lines = (await readFile(file, "utf8")).trimEnd().split("\n");
	expect(lines).toHaveLength(1000);
	const result = await readEvents(file);
	expect(result.errors).toEqual([]);
	expect(result.events.map((e) => e.seq)).toEqual(
		Array.from({ length: 1000 }, (_, i) => i),
	);
});

test("preserves a large body and special characters in single lines", async () => {
	const dir = join(await root(), "events");
	const recorder = new Recorder(dir, "run-1");
	const body = `"quote"\nline\u2028${"x".repeat(1_000_000)}`;
	expect(await recorder.append(event(0, body))).toEqual({ ok: true });
	await recorder.close();
	const path = join(dir, "run-1.jsonl");
	expect((await readFile(path, "utf8")).split("\n")).toHaveLength(2);
	expect((await readEvents(path)).events[0]?.request.body).toBe(body);
});

test("returns typed errors for invalid inputs and paths", async () => {
	const dir = await root();
	const blocked = join(dir, "file");
	await writeFile(blocked, "x");
	expect(await new Recorder(blocked, "run-1").append(event())).toMatchObject({
		ok: false,
		error: { kind: "io_error" },
	});
	const recorder = new Recorder(join(dir, "events"), "run-1");
	expect(await recorder.append({})).toMatchObject({
		ok: false,
		error: { kind: "invalid_event" },
	});
	expect(await recorder.append({ ...event(), runId: "other" })).toMatchObject({
		ok: false,
		error: { kind: "run_id_mismatch" },
	});
	expect(await new Recorder(dir, "../escape").append(event())).toMatchObject({
		ok: false,
		error: { kind: "invalid_run_id" },
	});
	const cyclic: { self?: unknown } = {};
	cyclic.self = cyclic;
	expect(await recorder.append(event(0, cyclic))).toMatchObject({
		ok: false,
		error: { kind: "serialization_error" },
	});
});

test("reports corrupt and truncated lines without losing valid events", async () => {
	const dir = await root();
	const file = join(dir, "run.jsonl");
	await writeFile(
		file,
		`${JSON.stringify(event(1))}\ninvalid\n{}\n${JSON.stringify(event(2))}\n{"v":`,
	);
	const result = await readEvents(file);
	expect(result.events.map((e) => e.seq)).toEqual([1, 2]);
	expect(
		result.errors.map((e) => ["line" in e ? e.line : undefined, e.kind]),
	).toEqual([
		[2, "invalid_json"],
		[3, "invalid_event"],
		[5, "truncated_line"],
	]);
});

test.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
	"returns a typed error for an unwritable directory",
	async () => {
		const dir = await root();
		await chmod(dir, 0o500);
		try {
			expect(await new Recorder(dir, "run-1").append(event())).toMatchObject({
				ok: false,
				error: { kind: "io_error" },
			});
		} finally {
			await chmod(dir, 0o700);
		}
	},
);

test("rejects a duplicate run without changing its file", async () => {
	const dir = join(await root(), "events");
	const first = new Recorder(dir, "run-1");
	expect(await first.append(event(1))).toEqual({ ok: true });
	const second = new Recorder(dir, "run-1");
	expect(await second.append(event(2))).toMatchObject({
		ok: false,
		error: { kind: "duplicate_run" },
	});
	await first.close();
	await second.close();
	expect(
		(await readEvents(join(dir, "run-1.jsonl"))).events.map((e) => e.seq),
	).toEqual([1]);
});

test("returns a typed error when a file cannot be read", async () => {
	const result = await readEvents(join(await root(), "missing.jsonl"));
	expect(result).toEqual({
		events: [],
		errors: [{ kind: "io_error", message: "Could not read events" }],
	});
});

test("returns an error when appending after close", async () => {
	const recorder = new Recorder(join(await root(), "events"), "run-1");
	await recorder.close();
	expect(await recorder.append(event())).toMatchObject({
		ok: false,
		error: { kind: "closed" },
	});
});

test("creates private directory and file permissions", async () => {
	if (process.platform === "win32") return;
	const dir = join(await root(), "events");
	const recorder = new Recorder(dir, "run-1");
	expect(await recorder.append(event())).toEqual({ ok: true });
	await recorder.close();
	expect((await stat(dir)).mode & 0o777).toBe(0o700);
	expect((await stat(join(dir, "run-1.jsonl"))).mode & 0o777).toBe(0o600);
});

test("returns an error if the output directory parent is missing", async () => {
	const dir = join(await root(), "missing", "child");
	expect(await new Recorder(dir, "run-1").append(event())).toMatchObject({
		ok: false,
		error: { kind: "io_error" },
	});
});

test("returns a distinct error when the run-file path is a directory", async () => {
	const dir = await root();
	await mkdir(join(dir, "run-1.jsonl"));
	expect(await new Recorder(dir, "run-1").append(event())).toMatchObject({
		ok: false,
		error: { kind: "run_path_is_directory" },
	});
});

test.skipIf(process.platform === "win32")(
	"creates private permissions under umask 000 in a child process",
	async () => {
		const dir = join(await root(), "events");
		const built = new URL("../dist/index.js", import.meta.url);
		const source = new URL("../src/index.ts", import.meta.url);
		const builtStat = await stat(built).catch(() => undefined);
		if (!builtStat || builtStat.mtimeMs < (await stat(source)).mtimeMs) {
			throw new Error("Recorder build missing or stale; run pnpm build first");
		}
		const moduleUrl = built.href;
		const script = `
 process.umask(0);
 const { Recorder } = await import(process.argv[1]);
 const { stat } = await import("node:fs/promises");
 const { join } = await import("node:path");
 const dir = process.argv[2];
 const recorder = new Recorder(dir, "run-1");
 const result = await recorder.append(JSON.parse(process.argv[3]));
 await recorder.close();
 console.log(JSON.stringify({ result, directory: (await stat(dir)).mode & 0o777, file: (await stat(join(dir, "run-1.jsonl"))).mode & 0o777 }));`;
		const { stdout } = await promisify(execFile)(process.execPath, [
			"--input-type=module",
			"-e",
			script,
			moduleUrl,
			dir,
			JSON.stringify(event()),
		]);
		expect(JSON.parse(stdout)).toEqual({
			result: { ok: true },
			directory: 0o700,
			file: 0o600,
		});
	},
);
