import { describe, expect, it } from "vitest";
import { handleMcpMessage } from "../src/mcp-server.js";

describe("MCP server (in-process transport)", () => {
  it("answers initialize with server info", async () => {
    const res = await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "initialize" });
    const result = res!.result as { serverInfo: { name: string }; protocolVersion: string };
    expect(result.serverInfo.name).toBe("bones-skeleton");
    expect(result.protocolVersion).toBe("2024-11-05");
  });

  it("lists the run_verification tool", async () => {
    const res = await handleMcpMessage({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    const result = res!.result as { tools: Array<{ name: string }> };
    expect(result.tools.map((t) => t.name)).toContain("run_verification");
  });

  it("runs a verification via tools/call and returns verdicts + digest", async () => {
    const res = await handleMcpMessage({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "run_verification",
        arguments: {
          claims: [{ id: "a", kind: "value", subject: "s", expected: 7 }],
          inlineEvidence: { a: 7 },
        },
      },
    });
    const result = res!.result as { content: Array<{ type: string; text: string }> };
    const payload = JSON.parse(result.content[0]!.text) as {
      verdicts: Array<{ claimId: string; verdict: string }>;
      digest: string;
    };
    expect(payload.verdicts[0]).toMatchObject({ claimId: "a", verdict: "VERIFIED" });
    expect(payload.digest).toMatch(/^[0-9a-f]{64}$/);
  });

  it("notifications get no response; unknown methods get an error, not a crash", async () => {
    expect(
      await handleMcpMessage({ method: "notifications/initialized" }),
    ).toBeNull();
    const res = await handleMcpMessage({ jsonrpc: "2.0", id: 9, method: "nope" });
    expect(res!.error?.code).toBe(-32601);
  });
});
