import type { FileHandle } from "node:fs/promises";
import { lstat, mkdir, open, readFile } from "node:fs/promises";
import { join } from "node:path";
import { type Event, eventSchema } from "@blackbox/core";

export type RecorderError = {
	kind:
		| "duplicate_run"
		| "run_path_is_directory"
		| "invalid_event"
		| "invalid_run_id"
		| "run_id_mismatch"
		| "serialization_error"
		| "io_error"
		| "closed";
	message: string;
};
export type AppendResult = { ok: true } | { ok: false; error: RecorderError };
const failure = (
	kind: RecorderError["kind"],
	message: string,
): AppendResult => ({ ok: false, error: { kind, message } });

export class Recorder {
	private queue: Promise<void> = Promise.resolve();
	private closed = false;
	private file?: FileHandle;
	private closePromise?: Promise<void>;

	constructor(
		private readonly dir: string,
		private readonly runId: string,
	) {}

	append(event: unknown): Promise<AppendResult> {
		if (this.closed)
			return Promise.resolve(failure("closed", "Recorder is closed"));
		const task = this.queue.then(() => this.write(event));
		this.queue = task.then(
			() => undefined,
			() => undefined,
		);
		return task;
	}

	private async write(input: unknown): Promise<AppendResult> {
		try {
			if (!/^[a-zA-Z0-9_-]+$/.test(this.runId))
				return failure("invalid_run_id", "Invalid run ID");
			const parsed = eventSchema.safeParse(input);
			if (!parsed.success) return failure("invalid_event", "Invalid event");
			if (parsed.data.runId !== this.runId)
				return failure(
					"run_id_mismatch",
					"Event run ID does not match recorder",
				);
			let line: string;
			try {
				line = `${JSON.stringify(parsed.data)}\n`;
			} catch {
				return failure(
					"serialization_error",
					"Event cannot be serialized as JSON",
				);
			}
			if (!this.file) {
				await mkdir(this.dir, { mode: 0o700 }).catch(
					(error: NodeJS.ErrnoException) => {
						if (error.code !== "EEXIST") throw error;
					},
				);
				try {
					this.file = await open(
						join(this.dir, `${this.runId}.jsonl`),
						"wx",
						0o600,
					);
				} catch (error) {
					if ((error as NodeJS.ErrnoException).code === "EEXIST") {
						const existing = await lstat(join(this.dir, `${this.runId}.jsonl`));
						if (existing.isDirectory())
							return failure(
								"run_path_is_directory",
								"Run file path is a directory",
							);
						return failure("duplicate_run", "Run file already exists");
					}
					throw error;
				}
			}
			await this.file.writeFile(line, "utf8");
			return { ok: true };
		} catch {
			return failure("io_error", "Could not append event");
		}
	}

	close(): Promise<void> {
		this.closed = true;
		this.closePromise ??= this.queue.then(async () => {
			await this.file?.close();
		});
		return this.closePromise;
	}
}

export type ReadError =
	| { kind: "io_error"; message: string }
	| {
			line: number;
			kind: "invalid_json" | "invalid_event" | "truncated_line";
			message: string;
	  };
export async function readEvents(
	path: string,
): Promise<{ events: Event[]; errors: ReadError[] }> {
	let content: string;
	try {
		content = await readFile(path, "utf8");
	} catch {
		return {
			events: [],
			errors: [{ kind: "io_error", message: "Could not read events" }],
		};
	}
	const lines = content.split("\n");
	const unterminated = content.length > 0 && !content.endsWith("\n");
	if (lines.at(-1) === "") lines.pop();
	const events: Event[] = [];
	const errors: ReadError[] = [];
	for (const [index, line] of lines.entries()) {
		if (unterminated && index === lines.length - 1) {
			errors.push({
				line: index + 1,
				kind: "truncated_line",
				message: "Line is not terminated",
			});
			continue;
		}
		let value: unknown;
		try {
			value = JSON.parse(line);
		} catch {
			errors.push({
				line: index + 1,
				kind: "invalid_json",
				message: "Invalid JSON",
			});
			continue;
		}
		const parsed = eventSchema.safeParse(value);
		if (parsed.success) events.push(parsed.data);
		else
			errors.push({
				line: index + 1,
				kind: "invalid_event",
				message: "Invalid event",
			});
	}
	return { events, errors };
}
