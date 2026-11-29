/**
 * MCP exposure (Requirement 6): a dependency-free MCP server over stdio.
 *
 * Protocol: newline-delimited JSON-RPC 2.0. Supports `initialize`,
 * `tools/list`, and `tools/call` for one tool, `run_verification`, which
 * runs the BONES pipeline over claims + inline evidence and returns the
 * verdicts and the report digest. Unknown methods get a JSON-RPC error;
 * the server never crashes on bad input.
 */
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import { runPipeline } from "./pipeline.js";
import type { Claim } from "./types.js";

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

const TOOL = {
  name: "run_verification",
  description:
    "Run the BONES pipeline: verify claims against inline evidence with deterministic checks and return per-claim verdicts (VERIFIED / CONTRADICTED / UNVERIFIABLE) plus the signed report digest.",
  inputSchema: {
    type: "object",
    properties: {
      claims: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            kind: { type: "string" },
            subject: { type: "string" },
            expected: {},
            tolerance: { type: "number" },
            note: { type: "string" },
          },
          required: ["id", "kind", "subject", "expected"],
        },
      },
      inlineEvidence: {
        type: "object",
        description: "Map of claim id -> evidence value for that claim.",
        additionalProperties: {},
      },
    },
    required: ["claims"],
  },
};

/**
 * Handle one JSON-RPC request. Returns a response object, or null for
 * notifications (which must not be answered).
 */
export async function handleMcpMessage(
  msg: JsonRpcRequest,
): Promise<JsonRpcResponse | null> {
  const id = msg.id ?? null;
  const ok = (result: unknown): JsonRpcResponse => ({ jsonrpc: "2.0", id, result });
  const fail = (code: number, message: string): JsonRpcResponse => ({
    jsonrpc: "2.0",
    id,
    error: { code, message },
  });

  switch (msg.method) {
    case "initialize":
      return ok({
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "bones-skeleton", version: "0.0.0" },
      });
    case "notifications/initialized":
    case "notifications/cancelled":
      return null;
    case "tools/list":
      return ok({ tools: [TOOL] });
    case "tools/call": {
      const params = msg.params ?? {};
      if (params["name"] !== TOOL.name) {
        return fail(-32602, `unknown tool: ${String(params["name"])}`);
      }
      const args = (params["arguments"] ?? {}) as {
        claims?: Claim[];
        inlineEvidence?: Record<string, string | number | boolean>;
      };
      try {
        const out = await runPipeline({
          claims: args.claims ?? [],
          inlineEvidence: args.inlineEvidence,
        });
        return ok({
          content: [
            {
              type: "text",
              text: JSON.stringify({
                verdicts: out.verdicts.map((v) => ({
                  claimId: v.claimId,
                  verdict: v.verdict,
                  pointers: v.pointers,
                })),
                digest: out.digest,
                generatedAt: out.generatedAt,
              }),
            },
          ],
        });
      } catch (err) {
        return fail(-32602, `run_verification failed: ${String(err)}`);
      }
    }
    default:
      return fail(-32601, `method not found: ${String(msg.method)}`);
  }
}

/** Stdio main: read newline-delimited JSON-RPC, write responses line by line. */
export function startMcpServer(): void {
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", (line) => {
    const trimmed = line.trim();
    if (trimmed === "") return;
    void (async () => {
      let msg: JsonRpcRequest;
      try {
        msg = JSON.parse(trimmed) as JsonRpcRequest;
      } catch {
        process.stdout.write(
          JSON.stringify({
            jsonrpc: "2.0",
            id: null,
            error: { code: -32700, message: "parse error" },
          }) + "\n",
        );
        return;
      }
      const response = await handleMcpMessage(msg);
      if (response !== null) process.stdout.write(JSON.stringify(response) + "\n");
    })();
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  startMcpServer();
}
