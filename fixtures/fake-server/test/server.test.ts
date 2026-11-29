import { once } from "node:events";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createFakeServer, PROTOCOL_VERSION } from "../src/index.js";

const server = createFakeServer();
let url: string;
beforeAll(async () => {
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	const address = server.address();
	if (!address || typeof address === "string")
		throw new Error("No TCP address");
	url = `http://127.0.0.1:${address.port}/mcp`;
});
afterAll(async () => {
	await new Promise<void>((resolve, reject) =>
		server.close((error) => (error ? reject(error) : resolve())),
	);
});

test("calls the greet tool over modern HTTP", async () => {
	const response = await fetch(url, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			accept: "application/json, text/event-stream",
			"mcp-protocol-version": PROTOCOL_VERSION,
			"mcp-method": "tools/call",
			"mcp-name": "greet",
		},
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: 1,
			method: "tools/call",
			params: {
				name: "greet",
				arguments: { name: "Hamza" },
				_meta: {
					"io.modelcontextprotocol/protocolVersion": PROTOCOL_VERSION,
					"io.modelcontextprotocol/clientCapabilities": {},
				},
			},
		}),
	});
	expect(response.status).toBe(200);
	expect(await response.json()).toMatchObject({
		jsonrpc: "2.0",
		id: 1,
		result: {
			resultType: "complete",
			content: [{ type: "text", text: "Hello, Hamza!" }],
		},
	});
});

test("rejects legacy initialization", async () => {
	const response = await fetch(url, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			accept: "application/json, text/event-stream",
		},
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: 2,
			method: "initialize",
			params: {
				protocolVersion: "2025-11-25",
				capabilities: {},
				clientInfo: { name: "test", version: "1" },
			},
		}),
	});
	expect(response.status).toBe(400);
	expect(await response.json()).toMatchObject({ error: { code: -32022 } });
});

test("streams request progress before releasing the final result", async () => {
	let release!: () => void;
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	const streaming = createFakeServer({ streaming: { release: gate } });
	streaming.listen(0, "127.0.0.1");
	await once(streaming, "listening");
	const address = streaming.address();
	if (!address || typeof address === "string")
		throw new Error("No TCP address");
	try {
		const response = await fetch(`http://127.0.0.1:${address.port}/mcp`, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				accept: "application/json, text/event-stream",
				"mcp-protocol-version": PROTOCOL_VERSION,
				"mcp-method": "tools/call",
				"mcp-name": "stream-greet",
			},
			body: JSON.stringify({
				jsonrpc: "2.0",
				id: 3,
				method: "tools/call",
				params: {
					name: "stream-greet",
					arguments: { name: "Hamza" },
					_meta: {
						"io.modelcontextprotocol/protocolVersion": PROTOCOL_VERSION,
						"io.modelcontextprotocol/clientCapabilities": {},
						progressToken: "fixture-progress",
					},
				},
			}),
		});
		expect(response.headers.get("content-type")).toContain("text/event-stream");
		const reader = response.body?.getReader();
		if (!reader) throw new Error("Missing response stream");
		const decoder = new TextDecoder();
		let received = "";
		while (!received.includes("notifications/progress")) {
			const chunk = await reader.read();
			if (chunk.done) throw new Error("Stream ended before progress");
			received += decoder.decode(chunk.value, { stream: true });
		}
		expect(received).toContain("fixture-progress");
		expect(received).not.toContain("Hello, Hamza!");
		release();
		for (;;) {
			const chunk = await reader.read();
			if (chunk.done) break;
			received += decoder.decode(chunk.value, { stream: true });
		}
		expect(received).toContain("Hello, Hamza!");
	} finally {
		release();
		await new Promise<void>((resolve, reject) =>
			streaming.close((error) => (error ? reject(error) : resolve())),
		);
	}
});
