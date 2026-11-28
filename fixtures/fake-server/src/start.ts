import { createFakeServer } from "./index.js";

const port = 3000;
createFakeServer().listen(port, "127.0.0.1", () => {
	console.log(`Fake MCP server listening at http://127.0.0.1:${port}/mcp`);
});
