import { createServer } from "node:http";
import {
	localhostHostValidation,
	localhostOriginValidation,
	toNodeHandler,
} from "@modelcontextprotocol/node";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

export const PROTOCOL_VERSION = "2026-07-28";

export function createFakeServer(
	options: { streaming?: { release: Promise<void> } } = {},
) {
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
			server.registerTool(
				"stream-greet",
				{
					description: "Emit progress before greeting",
					inputSchema: z.object({ name: z.string() }),
				},
				async ({ name }, ctx) => {
					const token = ctx.mcpReq._meta?.progressToken;
					if (token !== undefined)
						await ctx.mcpReq.notify({
							method: "notifications/progress",
							params: {
								progressToken: token,
								progress: 1,
								total: 2,
							},
						});
					await options.streaming?.release;
					return { content: [{ type: "text", text: `Hello, ${name}!` }] };
				},
			);
			return server;
		},
		{ legacy: "reject", responseMode: options.streaming ? "sse" : "json" },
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
