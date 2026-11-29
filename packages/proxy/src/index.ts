import { randomUUID } from "node:crypto";
import {
	createServer,
	request as httpRequest,
	type IncomingMessage,
	type ServerResponse,
} from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { pipeline, Transform } from "node:stream";

export type RelayEvent = {
	id: string;
	type: "start" | "request_chunk" | "response_chunk" | "end" | "error";
	method?: string;
	path?: string;
	status?: number;
	chunk?: Buffer;
	message?: string;
	observerErrors: number;
};
export type RelayOptions = {
	upstream: string;
	port: number;
	observer?: (event: RelayEvent) => void | Promise<void>;
	allowHosts?: string[];
	allowOrigins?: string[];
	connectTimeoutMs?: number;
	headersTimeoutMs?: number;
	copyLimit?: number;
	observerDrainTimeoutMs?: number;
};
const hop = new Set([
	"connection",
	"keep-alive",
	"proxy-authenticate",
	"proxy-authorization",
	"te",
	"trailer",
	"transfer-encoding",
	"upgrade",
]);
function headers(raw: string[], omitHost = false): string[] {
	const blocked = new Set(hop);
	for (let i = 0; i < raw.length; i += 2)
		if (raw[i]?.toLowerCase() === "connection")
			for (const value of (raw[i + 1] ?? "").split(","))
				blocked.add(value.trim().toLowerCase());
	if (omitHost) blocked.add("host");
	const out: string[] = [];
	for (let i = 0; i < raw.length; i += 2) {
		const name = raw[i];
		const value = raw[i + 1];
		if (
			name !== undefined &&
			value !== undefined &&
			!blocked.has(name.toLowerCase())
		)
			out.push(name, value);
	}
	return out;
}
function loopback(host: string): boolean {
	const name = host.toLowerCase().replace(/^\[|\]$/g, "");
	if (name === "localhost" || name === "::1") return true;
	return isIP(name) === 4 && name.startsWith("127.");
}
function permittedHost(host: string | undefined, allow: string[]): boolean {
	if (!host) return false;
	if (allow.includes(host.toLowerCase())) return true;
	try {
		const url = new URL(`http://${host}`);
		return (
			!url.username &&
			!url.password &&
			url.pathname === "/" &&
			!url.search &&
			!url.hash &&
			loopback(url.hostname)
		);
	} catch {
		return false;
	}
}
function permittedOrigin(origin: string | undefined, allow: string[]): boolean {
	if (!origin) return true;
	if (allow.includes(origin.toLowerCase())) return true;
	try {
		const url = new URL(origin);
		return (
			(url.protocol === "http:" || url.protocol === "https:") &&
			!url.username &&
			!url.password &&
			url.origin === origin &&
			loopback(url.hostname)
		);
	} catch {
		return false;
	}
}
export async function startRelay(
	options: RelayOptions,
): Promise<{ port: number; close: () => Promise<void> }> {
	const target = new URL(options.upstream);
	if (
		!["http:", "https:"].includes(target.protocol) ||
		target.username ||
		target.password ||
		target.search ||
		target.hash
	)
		throw new Error("Invalid upstream URL");
	const request = target.protocol === "https:" ? httpsRequest : httpRequest;
	const allowHosts = (options.allowHosts ?? []).map((x) => x.toLowerCase());
	const allowOrigins = (options.allowOrigins ?? []).map((x) => x.toLowerCase());
	const limit = Math.max(0, Math.min(options.copyLimit ?? 4096, 65536));
	const server = createServer(
		(client: IncomingMessage, response: ServerResponse) => {
			if (
				!permittedHost(client.headers.host, allowHosts) ||
				!permittedOrigin(client.headers.origin, allowOrigins)
			) {
				response.writeHead(403, { "content-type": "text/plain" });
				response.end("Forbidden");
				client.resume();
				return;
			}
			const id = randomUUID();
			let observerErrors = 0;
			let completed = false;
			let timedOut = false;
			let status: number | undefined;
			const pendingObservers: Promise<void>[] = [];
			const emit = (event: Omit<RelayEvent, "id" | "observerErrors">) => {
				try {
					const pending = options.observer?.({ id, observerErrors, ...event });
					if (pending) {
						const tracked = Promise.resolve(pending).then(
							() => undefined,
							() => {
								observerErrors++;
							},
						);
						pendingObservers.push(tracked);
					}
				} catch {
					observerErrors++;
				}
			};
			const finish = (message?: string) => {
				if (completed) return;
				completed = true;
				const drainMs = options.observerDrainTimeoutMs ?? 1000;
				const settled = Promise.allSettled(pendingObservers);
				const timer = new Promise<void>((resolve) => {
					const handle = setTimeout(resolve, drainMs);
					handle.unref();
				});
				void Promise.race([settled, timer]).then(() => {
					if (message) emit({ type: "error", message });
					emit({ type: "end", status });
				});
			};
			const path = `${target.pathname.replace(/\/$/, "")}${client.url?.startsWith("/") ? client.url : `/${client.url ?? ""}`}`;
			emit({ type: "start", method: client.method, path: client.url });
			const outboundHeaders = headers(client.rawHeaders, true);
			outboundHeaders.push("Host", target.host);
			const upstream = request({
				protocol: target.protocol,
				hostname: target.hostname,
				port: target.port || undefined,
				method: client.method,
				path,
				headers: outboundHeaders,
				agent: false,
			});
			let connectTimer: ReturnType<typeof setTimeout> | undefined = setTimeout(
				() => {
					timedOut = true;
					upstream.destroy(new Error("connect timeout"));
				},
				options.connectTimeoutMs ?? 10000,
			);
			let headerTimer: ReturnType<typeof setTimeout> | undefined;
			upstream.on("socket", (socket) => {
				const connected = () => {
					if (connectTimer) clearTimeout(connectTimer);
					connectTimer = undefined;
					headerTimer = setTimeout(() => {
						timedOut = true;
						upstream.destroy(new Error("header timeout"));
					}, options.headersTimeoutMs ?? 30000);
				};
				if (socket.connecting)
					socket.once(
						target.protocol === "https:" ? "secureConnect" : "connect",
						connected,
					);
				else connected();
			});
			upstream.on("response", (incoming) => {
				if (headerTimer) clearTimeout(headerTimer);
				headerTimer = undefined;
				status = incoming.statusCode ?? 502;
				response.writeHead(status, headers(incoming.rawHeaders));
				const copy = new Transform({
					transform(chunk: Buffer, _encoding, callback) {
						emit({
							type: "response_chunk",
							chunk: Buffer.from(chunk.subarray(0, limit)),
						});
						callback(null, chunk);
					},
				});
				pipeline(incoming, copy, response, (error) => {
					if (error) {
						response.destroy();
						finish("upstream response interrupted");
					} else finish();
				});
			});
			upstream.on("error", () => {
				if (connectTimer) clearTimeout(connectTimer);
				if (headerTimer) clearTimeout(headerTimer);
				if (!response.headersSent && !response.destroyed) {
					status = timedOut ? 504 : 502;
					response.writeHead(status, {
						"content-type": "text/plain",
						"x-blackbox-error": timedOut ? "timeout" : "upstream",
					});
					response.end(timedOut ? "Upstream timeout" : "Upstream unavailable");
				} else if (!response.destroyed) response.destroy();
				finish(timedOut ? "timeout" : "upstream error");
			});
			response.on("close", () => {
				if (!response.writableFinished) {
					upstream.destroy();
					finish("client disconnected");
				}
			});
			const copy = new Transform({
				transform(chunk: Buffer, _encoding, callback) {
					emit({
						type: "request_chunk",
						chunk: Buffer.from(chunk.subarray(0, limit)),
					});
					callback(null, chunk);
				},
			});
			pipeline(client, copy, upstream, (error) => {
				if (error && !upstream.destroyed) upstream.destroy(error);
			});
		},
	);
	await new Promise<void>((resolve, reject) => {
		server.once("error", reject);
		server.listen(options.port, "127.0.0.1", () => {
			server.off("error", reject);
			resolve();
		});
	});
	const address = server.address();
	if (!address || typeof address === "string")
		throw new Error("No TCP address");
	return {
		port: address.port,
		close: () =>
			new Promise<void>((resolve, reject) =>
				server.close((error) => (error ? reject(error) : resolve())),
			),
	};
}
