import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { detectEra, parseEvent, redactHeaders } from "../src/index.js";

test("redacts sensitive headers case insensitively and leaves the input alone", () => {
	const headers = {
		Authorization: "bearer",
		cOoKiE: "x",
		"Set-Cookie": ["a", "b"],
		"X-Api-Key": "k",
		"x-TOKEN-id": "t",
		Accept: "json",
	};
	expect(redactHeaders(headers)).toEqual({
		ok: true,
		value: {
			Authorization: "[REDACTED]",
			cOoKiE: "[REDACTED]",
			"Set-Cookie": "[REDACTED]",
			"X-Api-Key": "[REDACTED]",
			"x-TOKEN-id": "[REDACTED]",
			Accept: "json",
		},
	});
	expect(headers.Authorization).toBe("bearer");
	expect(redactHeaders(null)).toMatchObject({
		ok: false,
		error: { kind: "parse_failure" },
	});
});

test("validates events without throwing and permits missing bodies", () => {
	const event = {
		v: 1,
		runId: "run-1",
		seq: 0,
		ts: "2026-11-28T00:00:00Z",
		durationMs: 1,
		request: { method: "POST", path: "/mcp", headers: {} },
		response: { status: 200, headers: {} },
		rpc: { era: "unknown" },
	};
	expect(parseEvent(event)).toMatchObject({ ok: true });
	expect(parseEvent({ ...event, seq: -1 })).toMatchObject({
		ok: false,
		error: { kind: "parse_failure" },
	});
});

test("uses protocol version values, not header presence", () => {
	expect(
		detectEra({ headers: { "mCp-PrOtOcOl-VeRsIoN": "2025-11-25" } }).era,
	).toBe("legacy");
	expect(
		detectEra({ headers: { "MCP-Protocol-Version": "2026-07-28" } }).era,
	).toBe("modern");
	expect(detectEra({ headers: { "MCP-Protocol-Version": "bad" } }).era).toBe(
		"unknown",
	);
	expect(detectEra({})).toEqual({ era: "unknown", signals: [] });
	expect(detectEra({ body: "{" })).toMatchObject({
		era: "unknown",
		parseFailure: { kind: "parse_failure" },
	});
	expect(detectEra(null)).toMatchObject({
		era: "unknown",
		parseFailure: { kind: "parse_failure" },
	});
});

test("classifies independent signals and conflicts", () => {
	expect(detectEra({ body: { method: "server/discover" } }).era).toBe("modern");
	expect(
		detectEra({ headers: { "Mcp-Method": "tools/call", "Mcp-Name": "greet" } })
			.signals,
	).toHaveLength(2);
	expect(detectEra({ headers: { "Mcp-Session-Id": "s" } }).era).toBe("legacy");
	expect(
		detectEra({
			body: {
				params: {
					_meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28" },
				},
			},
		}).era,
	).toBe("modern");
	expect(detectEra({ body: { result: { resultType: "complete" } } }).era).toBe(
		"modern",
	);
	expect(
		detectEra({
			headers: { "Mcp-Session-Id": "s", "Mcp-Method": "tools/call" },
		}).era,
	).toBe("unknown");
});

test.each([
	["Mcp-Method", "tools/call", "header:mcp-method"],
	["Mcp-Name", "greet", "header:mcp-name"],
])("classifies %s on its own", (name, value, signal) => {
	expect(detectEra({ headers: { [name]: value } })).toEqual({
		era: "modern",
		signals: [signal],
	});
});

test.each([
	["2026-07-27", "unknown"],
	["2026-07-28", "modern"],
	["2026-07-29", "modern"],
] as const)("classifies metadata version %s", (version, era) => {
	expect(
		detectEra({
			body: {
				params: {
					_meta: { "io.modelcontextprotocol/protocolVersion": version },
				},
			},
		}).era,
	).toBe(era);
});

test.each([
	["null", null],
	["array", []],
	["number", 42],
	["string", "invalid"],
	["huge input", "x".repeat(1_000_000)],
	["__proto__ key", JSON.parse('{"__proto__":{"polluted":true}}') as unknown],
])("returns typed failures for hostile %s input", (_name, input) => {
	expect(parseEvent(input)).toMatchObject({
		ok: false,
		error: { kind: "parse_failure" },
	});
	expect(detectEra(input)).toMatchObject({
		era: "unknown",
		parseFailure: { kind: "parse_failure" },
	});
});

test.each([-32020, -32021, -32022])("recognizes modern error %s", (code) => {
	expect(detectEra({ body: { id: 1, error: { code } } })).toEqual({
		era: "modern",
		signals: [`error:${code}`],
	});
});

test("only inherits from a request with a matching non-null ID", () => {
	const request = { body: { id: 1, method: "initialize" } };
	expect(detectEra({ body: { id: 1, result: {} } }, request)).toEqual({
		era: "legacy",
		signals: ["paired:method:initialize"],
	});
	expect(detectEra({ body: { id: 2, result: {} } }, request).era).toBe(
		"unknown",
	);
	expect(
		detectEra(
			{ body: { id: null, result: {} } },
			{ body: { id: null, method: "initialize" } },
		).era,
	).toBe("unknown");
	expect(
		detectEra({ body: { id: 1, error: { code: -32022 } } }, request).era,
	).toBe("unknown");
});

test("replays the captured fixture request and response", () => {
	const trace = readFileSync(
		new URL(
			"../../../fixtures/sessions/legacy-initialize-rejected.trace",
			import.meta.url,
		),
		"utf8",
	);
	const extract = (start: string, end: string) => {
		const part = trace.split(start)[1]?.split(end)[0];
		if (!part) throw new Error("Missing trace section");
		return [...part.matchAll(/^([0-9a-f]{4}): (.*)$/gm)]
			.map((match) => match[2])
			.join("");
	};
	const request = { body: extract("=> Send data,", "== Info: upload") };
	const responseWire = extract("<= Recv data,", "== Info: Connection");
	const responseBody = responseWire.slice(
		responseWire.indexOf("{"),
		responseWire.lastIndexOf("}") + 1,
	);
	expect(detectEra(request).era).toBe("legacy");
	expect(detectEra({ body: responseBody }).era).toBe("modern");
	expect(detectEra({ body: responseBody }, request)).toMatchObject({
		era: "unknown",
		signals: ["error:-32022", "paired:method:initialize"],
	});
});
