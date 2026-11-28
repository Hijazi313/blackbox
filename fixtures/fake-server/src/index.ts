import { createServer } from "node:http";
import {
	localhostHostValidation,
	localhostOriginValidation,
	toNodeHandler,
} from "@modelcontextprotocol/node";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

export const PROTOCOL_VERSION = "2026-07-28";

export function createFakeServer() {
	const handler = createMcpHandler(
		() => {
			const server = new McpServer(
				{ name: "blackbox-fake-server", version: "1.0.0" },
				{ supportedProtocolVersions: [PROTOCOL_VERSION] },
			);
			server.registerTool(
				"greet",
				{
					description: "Greet someone by name",
					inputSchema: z.object({ name: z.string() }),
				},
				async ({ name }) => ({
					content: [{ type: "text", text: `Hello, ${name}!` }],
				}),
			);
			return server;
		},
		{ legacy: "reject", responseMode: "json" },
	);
	const handle = toNodeHandler(handler);
	const validateHost = localhostHostValidation();
	const validateOrigin = localhostOriginValidation();
	return createServer((req, res) => {
		if (!validateHost(req, res) || !validateOrigin(req, res)) return;
		if (req.url !== "/mcp") {
			res.writeHead(404).end();
			return;
		}
		void handle(req, res);
	});
}
