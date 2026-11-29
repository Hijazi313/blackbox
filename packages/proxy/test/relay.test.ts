import { once } from "node:events";
import { request } from "node:http";
import { expect, test } from "vitest";
import { startRelay } from "../src/index.js";
import { rawUpstream } from "./raw-upstream.js";

async function call(
	port: number,
	path: string,
	method = "GET",
	body?: Buffer,
	headers: Record<string, string> = {},
) {
	return new Promise<{ status: number; raw: string[]; body: Buffer }>(
		(resolve, reject) => {
			const req = request(
				{ hostname: "127.0.0.1", port, path, method, headers },
				(res) => {
					const chunks: Buffer[] = [];
					res.on("data", (chunk: Buffer) => chunks.push(chunk));
					res.on("end", () =>
						resolve({
							status: res.statusCode ?? 0,
							raw: res.rawHeaders,
							body: Buffer.concat(chunks),
						}),
					);
					res.on("error", reject);
				},
			);
			req.on("error", reject);
			req.end(body);
		},
	);
}
test("forwards 5 MB non-UTF8 response byte-for-byte while preserving path prefix", async () => {
	const body = Buffer.alloc(5 * 1024 * 1024, 0xff);
	let seenPath = "";
	const upstream = await rawUpstream((req, res) => {
		seenPath = req.url ?? "";
		res.writeHead(201, { "content-type": "application/json" });
		res.end(body);
	});
	const relay = await startRelay({
		upstream: `${upstream.url}/prefix`,
		port: 0,
	});
	try {
		const result = await call(
			relay.port,
			"/path?q=one",
			"POST",
			Buffer.from("abc"),
		);
		expect(result.status).toBe(201);
		expect(result.body.equals(body)).toBe(true);
		expect(seenPath).toBe("/prefix/path?q=one");
	} finally {
		await relay.close();
		await upstream.close();
	}
});

test("preserves duplicate Set-Cookie, strips hop-by-hop headers, rewrites Host, and forwards Authorization", async () => {
	let seenHost = "";
	let seenAuth = "";
	let seenClientHop: string | undefined;
	const upstream = await rawUpstream((req, res) => {
		seenHost = req.headers.host ?? "";
		seenAuth = req.headers.authorization ?? "";
		seenClientHop = req.headers["x-client-hop"] as string | undefined;
		res.writeHead(200, [
			"Set-Cookie",
			"a=1",
			"Set-Cookie",
			"b=2",
			"Connection",
			"close, x-remove",
			"x-remove",
			"bad",
			"Keep-Alive",
			"timeout=99",
		]);
		res.end("ok");
	});
	const relay = await startRelay({ upstream: upstream.url, port: 0 });
	try {
		const result = await call(relay.port, "/", "POST", Buffer.from("hi"), {
			authorization: "Bearer test",
			connection: "x-client-hop",
			"x-client-hop": "drop-me",
		});
		expect(result.status).toBe(200);
		expect(seenHost).toBe(new URL(upstream.url).host);
		expect(seenAuth).toBe("Bearer test");
		expect(seenClientHop).toBeUndefined();
		expect(
			result.raw.filter((x) => x.toLowerCase() === "set-cookie"),
		).toHaveLength(2);
		const pairs: [string, string][] = [];
		for (let i = 0; i < result.raw.length; i += 2) {
			pairs.push([
				(result.raw[i] ?? "").toLowerCase(),
				result.raw[i + 1] ?? "",
			]);
		}
		expect(pairs.some(([k]) => k === "x-remove")).toBe(false);
		expect(
			pairs.some(([k, v]) => k === "keep-alive" && v === "timeout=99"),
		).toBe(false);
	} finally {
		await relay.close();
		await upstream.close();
	}
});

test("swallows sync and async observer errors, reports deterministic count at end, and respects copy cap", async () => {
	const payload = Buffer.alloc(1024, 0x42);
	let maxCopy = 0;
	let endEventErrors: number | undefined;
	let endResolve!: () => void;
	const endSeen = new Promise<void>((resolve) => {
		endResolve = resolve;
	});
	const upstream = await rawUpstream((_req, res) => {
		res.writeHead(200);
		res.end(payload);
	});
	let calls = 0;
	const relay = await startRelay({
		upstream: upstream.url,
		port: 0,
		copyLimit: 64,
		observer: (event) => {
			maxCopy = Math.max(maxCopy, event.chunk?.length ?? 0);
			if (event.type === "end") {
				endEventErrors = event.observerErrors;
				endResolve();
				return;
			}
			calls++;
			if (calls % 2 === 0) return Promise.reject(new Error("async observer"));
			throw new Error("sync observer");
		},
	});
	try {
		const result = await call(relay.port, "/", "POST", Buffer.from("req"));
		await endSeen;
		expect(result.status).toBe(200);
		expect(result.body.equals(payload)).toBe(true);
		expect(maxCopy).toBeLessThanOrEqual(64);
		expect(maxCopy).toBeGreaterThan(0);
		expect(endEventErrors).toBe(calls);
	} finally {
		await relay.close();
		await upstream.close();
	}
});
test("streams the first SSE event before the upstream releases the second", async () => {
	let release!: () => void;
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	const upstream = await rawUpstream((_req, res) => {
		res.writeHead(200, {
			"content-type": "text/event-stream",
			"x-accel-buffering": "no",
		});
		res.write(": keepalive\n\ndata: one\n\n");
		void gate.then(() => res.end("data: two\n\n"));
	});
	const relay = await startRelay({ upstream: upstream.url, port: 0 });
	try {
		const res = await new Promise<import("node:http").IncomingMessage>(
			(resolve, reject) => {
				const req = request(
					{ host: "127.0.0.1", port: relay.port, path: "/" },
					resolve,
				);
				req.on("error", reject);
				req.end();
			},
		);
		const [first] = (await once(res, "data")) as [Buffer];
		expect(first.toString()).toContain("data: one");
		expect(first.toString()).toContain(": keepalive");
		expect(res.headers["x-accel-buffering"]).toBe("no");
		release();
		let rest = "";
		for await (const chunk of res) rest += String(chunk);
		expect(rest).toContain("data: two");
	} finally {
		release();
		await relay.close();
		await upstream.close();
	}
});
test("passes legacy headers and error bodies across GET and DELETE", async () => {
	const upstream = await rawUpstream((req, res) => {
		expect(req.headers["mcp-session-id"]).toBe("session");
		expect(req.headers["last-event-id"]).toBe("event");
		res.writeHead(405);
		res.end(Buffer.from([0, 255, 42]));
	});
	const relay = await startRelay({ upstream: upstream.url, port: 0 });
	try {
		for (const method of ["GET", "DELETE"]) {
			const result = await call(relay.port, "/mcp", method, undefined, {
				"Mcp-Session-Id": "session",
				"Last-Event-ID": "event",
			});
			expect(result.status).toBe(405);
			expect(result.body).toEqual(Buffer.from([0, 255, 42]));
		}
	} finally {
		await relay.close();
		await upstream.close();
	}
});
test("rejects non-loopback origin and host", async () => {
	const upstream = await rawUpstream((_req, res) => res.end("ok"));
	const relay = await startRelay({ upstream: upstream.url, port: 0 });
	try {
		expect(
			(
				await call(relay.port, "/", "GET", undefined, {
					origin: "https://example.com",
				})
			).status,
		).toBe(403);
		expect(
			(await call(relay.port, "/", "GET", undefined, { host: "example.com" }))
				.status,
		).toBe(403);
	} finally {
		await relay.close();
		await upstream.close();
	}
});
test("keeps concurrent exchanges isolated", async () => {
	const upstream = await rawUpstream((req, res) => {
		req.pipe(res);
	});
	const relay = await startRelay({ upstream: upstream.url, port: 0 });
	try {
		const results = await Promise.all(
			Array.from({ length: 50 }, (_, i) =>
				call(relay.port, "/", "POST", Buffer.from(`message-${i}`)),
			),
		);
		expect(results.map((r) => r.body.toString())).toEqual(
			Array.from({ length: 50 }, (_, i) => `message-${i}`),
		);
	} finally {
		await relay.close();
		await upstream.close();
	}
});

test("returns 502 and 504 with an error header before upstream headers", async () => {
	const dead = await rawUpstream((_req, res) => res.end());
	const deadUrl = dead.url;
	await dead.close();
	const missing = await startRelay({ upstream: deadUrl, port: 0 });
	try {
		const result = await call(missing.port, "/");
		expect(result.status).toBe(502);
		expect(result.raw.map((s) => s.toLowerCase())).toContain(
			"x-blackbox-error",
		);
	} finally {
		await missing.close();
	}
	const stalled = await rawUpstream((_req, _res) => {});
	const relay = await startRelay({
		upstream: stalled.url,
		port: 0,
		headersTimeoutMs: 30,
	});
	try {
		const result = await call(relay.port, "/");
		expect(result.status).toBe(504);
		expect(result.raw.map((s) => s.toLowerCase())).toContain(
			"x-blackbox-error",
		);
	} finally {
		await relay.close();
		await stalled.close();
	}
});

test("client disconnect aborts the upstream stream", async () => {
	let aborted!: () => void;
	const seen = new Promise<void>((resolve) => {
		aborted = resolve;
	});
	const upstream = await rawUpstream((_req, res) => {
		res.on("close", aborted);
		res.writeHead(200);
		res.write("first");
	});
	const relay = await startRelay({ upstream: upstream.url, port: 0 });
	try {
		const res = await new Promise<import("node:http").IncomingMessage>(
			(resolve, reject) => {
				const req = request({ host: "127.0.0.1", port: relay.port }, resolve);
				req.on("error", reject);
				req.end();
			},
		);
		await once(res, "data");
		res.destroy();
		await seen;
	} finally {
		await relay.close();
		await upstream.close();
	}
});

test("upstream disconnect destroys the client response", async () => {
	let release!: () => void;
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	const upstream = await rawUpstream((_req, res) => {
		res.writeHead(200, { "content-length": "100" });
		res.write("partial");
		void gate.then(() => res.destroy());
	});
	const relay = await startRelay({ upstream: upstream.url, port: 0 });
	try {
		const res = await new Promise<import("node:http").IncomingMessage>(
			(resolve, reject) => {
				const req = request({ host: "127.0.0.1", port: relay.port }, resolve);
				req.on("error", reject);
				req.end();
			},
		);
		await once(res, "data");
		const closed = new Promise<void>((resolve) => res.once("close", resolve));
		res.on("error", () => {});
		release();
		await closed;
		expect(res.complete).toBe(false);
	} finally {
		release();
		await relay.close();
		await upstream.close();
	}
});

test("forwards empty notifications and error payloads byte for byte", async () => {
	const legacyRejected = Buffer.from(
		'{"jsonrpc":"2.0","error":{"code":-32022,"message":"Unsupported protocol version: 2025-11-25","data":{"supported":["2026-07-28"],"requested":"2025-11-25"}},"id":2}',
	);
	const bodies = new Map<number, Buffer>([
		[400, legacyRejected],
		[404, Buffer.from([0, 255, 1])],
		[405, Buffer.from("not allowed")],
	]);
	const upstream = await rawUpstream((req, res) => {
		const status = Number(req.url?.slice(1));
		res.writeHead(status);
		res.end(bodies.get(status));
	});
	const relay = await startRelay({ upstream: upstream.url, port: 0 });
	try {
		for (const status of [202, 400, 404, 405]) {
			const result = await call(relay.port, `/${status}`, "POST");
			expect(result.status).toBe(status);
			expect(result.body).toEqual(bodies.get(status) ?? Buffer.alloc(0));
		}
	} finally {
		await relay.close();
		await upstream.close();
	}
});

test("relays a modern fixture progress event before its final result", async () => {
	const { createFakeServer, PROTOCOL_VERSION } = await import(
		"../../../fixtures/fake-server/src/index.js"
	);
	let release!: () => void;
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	const fixture = createFakeServer({ streaming: { release: gate } });
	fixture.listen(0, "127.0.0.1");
	await once(fixture, "listening");
	const address = fixture.address();
	if (!address || typeof address === "string")
		throw new Error("No TCP address");
	const relay = await startRelay({
		upstream: `http://127.0.0.1:${address.port}`,
		port: 0,
	});
	try {
		for (const method of ["GET", "DELETE"]) {
			const result = await call(relay.port, "/mcp", method, undefined, {
				"Mcp-Session-Id": "session",
				"Last-Event-ID": "event",
			});
			expect(result.status).toBe(405);
		}
		const body = Buffer.from(
			JSON.stringify({
				jsonrpc: "2.0",
				id: 1,
				method: "tools/call",
				params: {
					name: "stream-greet",
					arguments: { name: "Hamza" },
					_meta: {
						"io.modelcontextprotocol/protocolVersion": PROTOCOL_VERSION,
						"io.modelcontextprotocol/clientCapabilities": {},
						progressToken: "progress",
					},
				},
			}),
		);
		const res = await new Promise<import("node:http").IncomingMessage>(
			(resolve, reject) => {
				const req = request(
					{
						hostname: "127.0.0.1",
						port: relay.port,
						path: "/mcp",
						method: "POST",
						headers: {
							"content-type": "application/json",
							accept: "application/json, text/event-stream",
							"mcp-protocol-version": PROTOCOL_VERSION,
							"mcp-method": "tools/call",
							"mcp-name": "stream-greet",
						},
					},
					resolve,
				);
				req.on("error", reject);
				req.end(body);
			},
		);
		let data = "";
		let released = false;
		for await (const chunk of res) {
			data += String(chunk);
			if (!released && data.includes("notifications/progress")) {
				expect(data).not.toContain("Hello, Hamza!");
				released = true;
				release();
			}
		}
		expect(data).toContain("Hello, Hamza!");
	} finally {
		release();
		await relay.close();
		await new Promise<void>((resolve, reject) =>
			fixture.close((err) => (err ? reject(err) : resolve())),
		);
	}
});

test("applies backpressure to upstream when the client stops reading", async () => {
	const chunk = Buffer.alloc(64 * 1024, 0x61); // 64 KiB chunks
	const totalChunks = 512; // 32 MiB total
	let acceptedChunks = 0;
	let hitBackpressure!: () => void;
	const backpressureSeen = new Promise<void>((resolve) => {
		hitBackpressure = resolve;
	});
	const upstream = await rawUpstream((_req, res) => {
		res.writeHead(200, { "content-type": "application/octet-stream" });
		const pump = () => {
			while (acceptedChunks < totalChunks) {
				acceptedChunks++;
				if (!res.write(chunk)) {
					hitBackpressure();
					res.once("drain", pump);
					return;
				}
			}
			res.end();
		};
		pump();
	});
	const relay = await startRelay({ upstream: upstream.url, port: 0 });
	try {
		const res = await new Promise<import("node:http").IncomingMessage>(
			(resolve, reject) => {
				const req = request(
					{ hostname: "127.0.0.1", port: relay.port, path: "/slow" },
					resolve,
				);
				req.on("error", reject);
				req.end();
			},
		);
		res.pause();
		await backpressureSeen;
		// Allow the relay's downstream buffers to fill and settle into a plateau
		await new Promise((resolve) => setTimeout(resolve, 50));
		const plateau = acceptedChunks;
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(acceptedChunks).toBe(plateau);
		expect(acceptedChunks).toBeLessThan(totalChunks);

		const received: Buffer[] = [];
		res.on("data", (part: Buffer) => received.push(part));
		res.resume();
		await once(res, "end");
		const full = Buffer.concat(received);
		expect(full.length).toBe(totalChunks * chunk.length);
		expect(full.every((b) => b === 0x61)).toBe(true);
	} finally {
		await relay.close();
		await upstream.close();
	}
});
