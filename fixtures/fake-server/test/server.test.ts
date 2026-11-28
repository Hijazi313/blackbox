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
