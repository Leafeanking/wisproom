import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";
import { describe, expect, it } from "vitest";
import { TabRelayController } from "../../../src/client/ai/tab-relay";
import { createWorkspaceDoc } from "../../../src/client/yjs/doc-store";
import type { AiMessageRecord } from "../../../src/shared/contracts";

describe("Tab Relay Prompt Status Lifecycle", () => {
  it("transitions relayed user prompt records from pending -> claimed -> complete, error, and aborted", async () => {
    const ydoc = new Y.Doc();
    const awareness = new Awareness(ydoc);
    const ws = createWorkspaceDoc(ydoc);

    let mode: "complete" | "error" | "hang" = "complete";
    const releaseHangs: Array<() => void> = [];

    const relay = new TabRelayController({
      ydoc,
      awareness,
      executeTurn: async (msg, signal) => {
        if (mode === "complete") {
          ws.enqueueAiPrompt({
            id: `reply-${msg.id}`,
            authorClientId: ydoc.clientID,
            role: "assistant",
            content: "Done!",
            status: "complete",
            createdAt: Date.now(),
          });
          return;
        }
        if (mode === "error") {
          ws.enqueueAiPrompt({
            id: `reply-${msg.id}`,
            authorClientId: ydoc.clientID,
            role: "assistant",
            content: "",
            status: "error",
            errorMessage: "Provider 500",
            createdAt: Date.now(),
          });
          return;
        }
        await new Promise<void>((resolve) => {
          releaseHangs.push(resolve);
          signal.addEventListener("abort", () => resolve(), { once: true });
        });
      },
    });

    relay.enableRelay(10);

    // 1. Normal completion
    const msgOk: AiMessageRecord = {
      id: "req-ok",
      authorClientId: 999,
      role: "user",
      prompt: "First",
      status: "pending",
      createdAt: Date.now(),
    };
    ws.enqueueAiPrompt(msgOk);
    await new Promise((r) => setTimeout(r, 15));
    expect(ws.getAiMessages().find((m) => m.id === "req-ok")?.status).toBe(
      "complete"
    );

    // 2. Error propagation
    mode = "error";
    ws.enqueueAiPrompt({
      ...msgOk,
      id: "req-err",
      prompt: "Second",
    });
    await new Promise((r) => setTimeout(r, 15));
    const errRecord = ws.getAiMessages().find((m) => m.id === "req-err");
    expect(errRecord?.status).toBe("error");
    expect(errRecord?.errorMessage).toBe("Provider 500");

    // 3. Mid-flight abort via revokeRelay()
    mode = "hang";
    ws.enqueueAiPrompt({
      ...msgOk,
      id: "req-hang",
      prompt: "Third",
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(ws.getAiMessages().find((m) => m.id === "req-hang")?.status).toBe(
      "claimed"
    );

    relay.revokeRelay();
    for (const fn of releaseHangs) fn();
    await new Promise((r) => setTimeout(r, 15));
    expect(ws.getAiMessages().find((m) => m.id === "req-hang")?.status).toBe(
      "aborted"
    );

    relay.destroy();
  });
});
