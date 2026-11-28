import { z } from "zod";

const headersSchema = z.record(
	z.string(),
	z.union([z.string(), z.array(z.string())]),
);
const rpcIdSchema = z.union([z.string(), z.number(), z.null()]);

export const eventSchema = z.object({
	v: z.literal(1),
	runId: z.string().min(1),
	seq: z.number().int().nonnegative(),
	ts: z.iso.datetime(),
	durationMs: z.number().nonnegative(),
	request: z.object({
		method: z.string(),
		path: z.string(),
		headers: headersSchema,
		body: z.unknown().optional(),
	}),
	response: z.object({
		status: z.number().int().min(100).max(599),
		headers: headersSchema,
		body: z.unknown().optional(),
	}),
	rpc: z.object({
		era: z.enum(["legacy", "modern", "unknown"]),
		method: z.string().optional(),
		name: z.string().optional(),
		id: rpcIdSchema.optional(),
	}),
	error: z.object({ kind: z.string(), message: z.string() }).optional(),
});
export type Event = z.infer<typeof eventSchema>;
export type ParseFailure = {
	ok: false;
	error: { kind: "parse_failure"; message: string };
};
export function parseEvent(
	input: unknown,
): { ok: true; value: Event } | ParseFailure {
	const result = eventSchema.safeParse(input);
	return result.success
		? { ok: true, value: result.data }
		: { ok: false, error: { kind: "parse_failure", message: "Invalid event" } };
}

export function redactHeaders(
	input: unknown,
): { ok: true; value: Record<string, string | string[]> } | ParseFailure {
	const parsed = headersSchema.safeParse(input);
	if (!parsed.success)
		return {
			ok: false,
			error: { kind: "parse_failure", message: "Invalid headers" },
		};
	const result: Record<string, string | string[]> = {};
	for (const [name, value] of Object.entries(parsed.data)) {
		const lower = name.toLowerCase();
		Object.defineProperty(result, name, {
			value:
				["authorization", "cookie", "set-cookie"].includes(lower) ||
				lower.includes("token") ||
				lower.includes("key")
					? "[REDACTED]"
					: value,
			enumerable: true,
			writable: true,
			configurable: true,
		});
	}
	return { ok: true, value: result };
}

const messageSchema = z.object({
	headers: headersSchema.optional(),
	body: z.unknown().optional(),
});
const rpcSchema = z
	.object({
		id: rpcIdSchema.optional(),
		method: z.string().optional(),
		params: z.unknown().optional(),
		result: z.unknown().optional(),
		error: z.unknown().optional(),
	})
	.passthrough();
type Era = "legacy" | "modern" | "unknown";
export type EraResult = {
	era: Era;
	signals: string[];
	parseFailure?: ParseFailure["error"];
};
function record(value: unknown): Record<string, unknown> | undefined {
	return value !== null && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: undefined;
}
function versionEra(value: unknown): Era {
	if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
		return "unknown";
	const [year, month, day] = value.split("-").map(Number);
	if (year === undefined || month === undefined || day === undefined)
		return "unknown";
	const date = new Date(Date.UTC(year, month - 1, day));
	if (date.toISOString().slice(0, 10) !== value) return "unknown";
	return value >= "2026-07-28"
		? "modern"
		: value <= "2025-11-25"
			? "legacy"
			: "unknown";
}
function inspect(input: unknown): {
	signals: { era: Exclude<Era, "unknown">; text: string }[];
	rpc?: z.infer<typeof rpcSchema>;
	failure?: ParseFailure["error"];
} {
	if (
		input !== null &&
		typeof input === "object" &&
		Object.hasOwn(input, "__proto__")
	)
		return {
			signals: [],
			failure: { kind: "parse_failure", message: "Invalid message envelope" },
		};
	const parsed = messageSchema.safeParse(input);
	if (!parsed.success)
		return {
			signals: [],
			failure: { kind: "parse_failure", message: "Invalid message envelope" },
		};
	const signals: { era: "legacy" | "modern"; text: string }[] = [];
	const add = (era: "legacy" | "modern", text: string) =>
		signals.push({ era, text });
	for (const [name, value] of Object.entries(parsed.data.headers ?? {})) {
		const lower = name.toLowerCase();
		if (lower === "mcp-session-id") add("legacy", "header:mcp-session-id");
		if (lower === "mcp-method" || lower === "mcp-name")
			add("modern", `header:${lower}`);
		if (lower === "mcp-protocol-version")
			for (const v of Array.isArray(value) ? value : [value]) {
				const era = versionEra(v);
				if (era !== "unknown") add(era, `header:mcp-protocol-version=${v}`);
			}
	}
	let body = parsed.data.body;
	if (body === undefined || body === null) return { signals };
	if (typeof body === "string") {
		try {
			body = JSON.parse(body) as unknown;
		} catch {
			return {
				signals,
				failure: { kind: "parse_failure", message: "Invalid JSON body" },
			};
		}
	}
	const rpc = rpcSchema.safeParse(body);
	if (!rpc.success)
		return {
			signals,
			failure: { kind: "parse_failure", message: "Invalid RPC body" },
		};
	if (rpc.data.method === "initialize") add("legacy", "method:initialize");
	if (rpc.data.method === "server/discover")
		add("modern", "method:server/discover");
	const meta = record(record(rpc.data.params)?._meta);
	const version = meta?.["io.modelcontextprotocol/protocolVersion"];
	const era = versionEra(version);
	if (era === "modern") add(era, `meta:protocol-version=${version}`);
	if (record(rpc.data.result)?.resultType !== undefined)
		add("modern", "result:resultType");
	const code = record(rpc.data.error)?.code;
	if (code === -32020 || code === -32021 || code === -32022)
		add("modern", `error:${code}`);
	return { signals, rpc: rpc.data };
}
export function detectEra(
	message: unknown,
	pairedRequest?: unknown,
): EraResult {
	const current = inspect(message);
	if (current.failure)
		return {
			era: "unknown",
			signals: current.signals.map((s) => s.text),
			parseFailure: current.failure,
		};
	const signals = [...current.signals];
	if (
		pairedRequest !== undefined &&
		current.rpc &&
		current.rpc.method === undefined &&
		(current.rpc.result !== undefined || current.rpc.error !== undefined) &&
		current.rpc.id !== undefined &&
		current.rpc.id !== null
	) {
		const paired = inspect(pairedRequest);
		if (paired.failure)
			return {
				era: "unknown",
				signals: signals.map((s) => s.text),
				parseFailure: paired.failure,
			};
		if (paired.rpc?.method !== undefined && paired.rpc.id === current.rpc.id)
			signals.push(
				...paired.signals.map((s) => ({ ...s, text: `paired:${s.text}` })),
			);
	}
	const eras = new Set(signals.map((s) => s.era));
	return {
		era: eras.size === 1 ? (signals[0]?.era ?? "unknown") : "unknown",
		signals: signals.map((s) => s.text),
	};
}
