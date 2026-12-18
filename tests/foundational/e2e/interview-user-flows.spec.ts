import { expect, test } from "@playwright/test";
import { TEST_IDS } from "../../../src/shared/contracts";

test.describe("Interview End-to-End User Flows & UX Guardrails", () => {
  test("supports landing room join, duplicate file validation, two-step delete, active file header, Ctrl+Enter Map/Set output, TS diagnostics, Clear & Stop", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByTestId(TEST_IDS.templateOption("ts-console")).click();
    await page.getByTestId(TEST_IDS.createRoomBtn).click();
    await expect(page).toHaveURL(/\/r\/[A-Za-z0-9_-]{21}$/);
    const roomUrl = page.url();
    const roomId = roomUrl.split("/r/")[1]!;

    // Navigate home and test Join Existing Room validation + success
    await page.getByRole("button", { name: "WispRoom" }).click();
    await page.getByTestId(TEST_IDS.joinRoomInput).fill("invalid-room");
    await page.getByTestId(TEST_IDS.joinRoomBtn).click();
    await expect(page.getByTestId(TEST_IDS.joinRoomError)).toBeVisible();

    await page.getByTestId(TEST_IDS.joinRoomInput).fill(roomId);
    await page.getByTestId(TEST_IDS.joinRoomBtn).click();
    await expect(page).toHaveURL(new RegExp(`/r/${roomId}$`));

    // Active file header & entrypoint indicator
    await expect(page.getByTestId(TEST_IDS.activeFileHeader)).toContainText(
      "index.ts"
    );
    await expect(page.getByTestId(TEST_IDS.entrypointIndicator)).toContainText(
      "Entrypoint: index.ts"
    );
    await page.getByTestId(TEST_IDS.fileItem("math.ts")).click();
    await expect(page.getByTestId(TEST_IDS.activeFileHeader)).toContainText(
      "math.ts"
    );
    await expect(page.getByTestId(TEST_IDS.entrypointIndicator)).toContainText(
      "Entrypoint: index.ts"
    );
    await page.getByTestId(TEST_IDS.fileItem("index.ts")).click();

    // Duplicate filename rejected cleanly
    await page.getByTestId(TEST_IDS.newFileBtn).click();
    const newInput = page.getByPlaceholder("e.g. helpers.py");
    await newInput.fill("index.ts");
    await newInput.press("Enter");
    await expect(page.getByTestId(TEST_IDS.fileValidationError)).toContainText(
      "already exists"
    );
    await newInput.press("Escape");
    await expect(page.getByTestId(TEST_IDS.fileItem("index.ts"))).toHaveCount(1);

    // Two-step delete confirmation: cancel preserves, confirm deletes
    await page.getByTestId(TEST_IDS.newFileBtn).click();
    await page.getByPlaceholder("e.g. helpers.py").fill("notes.ts");
    await page.getByPlaceholder("e.g. helpers.py").press("Enter");
    await expect(page.getByTestId(TEST_IDS.fileItem("notes.ts"))).toBeVisible();

    const notesRow = page
      .getByTestId(TEST_IDS.fileItem("notes.ts"))
      .locator("..");
    await notesRow.hover();
    await page.getByRole("button", { name: "Delete notes.ts" }).click();
    await page.getByTestId(TEST_IDS.cancelDeleteFileBtn).click();
    await expect(page.getByTestId(TEST_IDS.fileItem("notes.ts"))).toBeVisible();

    await notesRow.hover();
    await page.getByRole("button", { name: "Delete notes.ts" }).click();
    await page.getByTestId(TEST_IDS.confirmDeleteFileBtn).click();
    await expect(page.getByTestId(TEST_IDS.fileItem("notes.ts"))).toHaveCount(0);

    // Select index.ts and execute Map/Set via Ctrl+Enter
    await page.getByTestId(TEST_IDS.fileItem("index.ts")).click();
    const editor = page.getByTestId(TEST_IDS.monacoEditorContainer);
    await editor.click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type(
      'console.log(new Map([["k", 7]]), new Set(["a", "b"]));',
      { delay: 2 }
    );
    await page.keyboard.press("Control+Enter");

    const consoleOut = page.getByTestId(TEST_IDS.executionOutputConsole);
    await expect(consoleOut).toContainText("Map(1) { 'k' => 7 }");
    await expect(consoleOut).toContainText("Set(2) { 'a', 'b' }");

    // Clear output resets console state
    await page.getByTestId(TEST_IDS.clearOutputBtn).click();
    await expect(consoleOut).not.toContainText("Map(1)");

    // TypeScript diagnostics surface in Diagnostics tab
    await editor.click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type('const broken: number = "oops";', { delay: 2 });
    const diagTab = page.getByRole("button", { name: /Diagnostics/ });
    await expect(diagTab).not.toContainText("Diagnostics (0)", {
      timeout: 15_000,
    });
    await diagTab.click();
    await expect(page.getByTestId(TEST_IDS.diagnosticsPanel)).toContainText(
      "index.ts"
    );

    // Stop button cancels hung loop with explicit message
    await page.getByRole("button", { name: /Output/ }).click();
    await editor.click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("while (true) {}", { delay: 2 });
    await page.getByTestId(TEST_IDS.runCodeBtn).click();
    await expect(page.getByTestId(TEST_IDS.stopRunBtn)).toBeEnabled();
    await page.getByTestId(TEST_IDS.stopRunBtn).click();
    await expect(consoleOut).toContainText("Execution stopped by user.");
  });

  test("renders React Live Preview compile error overlay instead of stale UI and clears on recovery", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByTestId(TEST_IDS.templateOption("react-preview")).click();
    await page.getByTestId(TEST_IDS.createRoomBtn).click();
    await expect(page.getByTestId(TEST_IDS.previewIframe)).toBeVisible();

    const editor = page.getByTestId(TEST_IDS.monacoEditorContainer);
    await editor.click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("export default function App() { return <div>broken; }", {
      delay: 2,
    });
    await page.getByTestId(TEST_IDS.runCodeBtn).click();

    await expect(page.getByTestId(TEST_IDS.previewErrorOverlay)).toBeVisible();

    await editor.click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type(
      "export default function App() { return <div>Recovered</div>; }",
      { delay: 2 }
    );
    await page.getByTestId(TEST_IDS.runCodeBtn).click();

    await expect(page.getByTestId(TEST_IDS.previewErrorOverlay)).toHaveCount(0);
  });

  test("supports RAM-only self identity editing, automatic Follow detach, and zero ghost peers when remote tab closes", async ({
    browser,
  }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    await pageA.goto("/");
    await pageA.getByTestId(TEST_IDS.templateOption("ts-console")).click();
    await pageA.getByTestId(TEST_IDS.createRoomBtn).click();
    await expect(pageA).toHaveURL(/\/r\/[A-Za-z0-9_-]{21}$/);

    await pageB.goto(pageA.url());

    // Self-identity edit propagates to remote peer without touching Web Storage
    await pageA.getByTestId(TEST_IDS.selfIdentityBtn).click();
    await pageA.getByTestId(TEST_IDS.selfIdentityInput).fill("Alex (Host)");
    await pageA.getByTestId(TEST_IDS.selfIdentityInput).press("Enter");
    await expect(pageA.getByTestId(TEST_IDS.selfIdentityBtn)).toContainText(
      "Alex (Host)"
    );
    await expect(pageB.locator('button[data-testid^="follow-peer-"]')).toContainText(
      "Alex (Host)"
    );

    const storageCounts = await pageA.evaluate(() => ({
      ls: localStorage.length,
      ss: sessionStorage.length,
    }));
    expect(storageCounts).toEqual({ ls: 0, ss: 0 });

    // Page A follows Page B, then Page B closes -> pill, presence dot, and banner clear
    const followB = pageA.locator('button[data-testid^="follow-peer-"]').first();
    await expect(followB).toBeVisible();
    await followB.click();
    await expect(pageA.getByTestId(TEST_IDS.followStatusBanner)).toBeVisible();

    await ctxB.close();

    await expect(
      pageA.locator('button[data-testid^="follow-peer-"]')
    ).toHaveCount(0, { timeout: 5000 });
    await expect(pageA.getByTestId(TEST_IDS.followStatusBanner)).toHaveCount(0);
    // Only Page A's own presence dot remains
    await expect(pageA.getByTestId(TEST_IDS.filePresenceDot)).toHaveCount(1);

    await ctxA.close();
  });

  test("enforces BYOK validation, no premature /models leaks, custom model persistence, multi-turn history, thinking/stop, and relayed complete status", async ({
    browser,
  }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    const evilRequests: string[] = [];
    await pageA.route("https://evil.example.com/**", async (route) => {
      evilRequests.push(route.request().url());
      await route.abort();
    });

    const capturedChatBodies: Array<{
      messages: Array<{ role: string; content: string }>;
    }> = [];
    let turnCounter = 0;

    await pageA.route("http://127.0.0.1:18888/v1/**", async (route) => {
      const url = route.request().url();
      if (url.endsWith("/models")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            data: [{ id: "nokeepai/Qwen4-35B-A3B-Unbound-GGUF" }],
          }),
        });
        return;
      }

      turnCounter += 1;
      const body = JSON.parse(route.request().postData() ?? "{}") as {
        messages: Array<{ role: string; content: string }>;
      };
      capturedChatBodies.push(body);

      if (turnCounter === 1) {
        await route.fulfill({
          status: 200,
          headers: { "content-type": "text/event-stream" },
          body: [
            'data: {"choices":[{"delta":{"reasoning_content":"Analyzing workspace..."}}]}\n\n',
            'data: {"choices":[{"delta":{"content":"Turn 1 answer."}}]}\n\n',
            "data: [DONE]\n\n",
          ].join(""),
        });
        return;
      }

      if (turnCounter === 2) {
        await route.fulfill({
          status: 200,
          headers: { "content-type": "text/event-stream" },
          body: [
            'data: {"choices":[{"delta":{"content":"Turn 2 remembered Turn 1."}}]}\n\n',
            "data: [DONE]\n\n",
          ].join(""),
        });
        return;
      }

      // Turn 3 stalls until client aborts via Stop button
      await new Promise((r) => setTimeout(r, 10_000));
      await route.abort();
    });

    await pageA.goto("/");
    await pageA.getByTestId(TEST_IDS.templateOption("ts-console")).click();
    await pageA.getByTestId(TEST_IDS.createRoomBtn).click();
    await expect(pageA).toHaveURL(/\/r\/[A-Za-z0-9_-]{21}$/);
    await pageB.goto(pageA.url());

    // Dialog a11y + validation guardrails
    await pageA.getByTestId(TEST_IDS.byokOpenModalBtn).click();
    const modal = pageA.getByTestId(TEST_IDS.byokModal);
    await expect(modal).toHaveAttribute("role", "dialog");
    await expect(modal).toHaveAttribute("aria-modal", "true");

    // Empty key on OpenAI rejected
    await pageA.getByTestId(TEST_IDS.byokSaveBtn).click();
    await expect(pageA.getByTestId(TEST_IDS.byokValidationError)).toBeVisible();

    // Unpinned custom URL rejected under OpenAI without leaking key to /models
    await pageA
      .getByTestId(TEST_IDS.byokBaseUrlInput)
      .fill("https://evil.example.com/v1");
    await pageA.getByTestId(TEST_IDS.byokApiKeyInput).fill("sk-never-leak");
    await pageA.getByTestId(TEST_IDS.byokSaveBtn).click();
    await expect(pageA.getByTestId(TEST_IDS.byokValidationError)).toContainText(
      "https://api.openai.com"
    );
    expect(evilRequests).toHaveLength(0);

    // Custom provider + custom model tag preserved on reopen
    await pageA.getByTestId(TEST_IDS.byokProviderSelect).selectOption("custom");
    await pageA
      .getByTestId(TEST_IDS.byokBaseUrlInput)
      .fill("http://127.0.0.1:18888/v1");
    await pageA.getByTestId(TEST_IDS.byokApiKeyInput).fill("sk-custom-relay");
    await pageA
      .getByTestId(TEST_IDS.byokModelInput)
      .fill("nokeepai/Qwen4-35B-A3B-Unbound-GGUF:Q4_K_M");
    await pageA.getByTestId(TEST_IDS.byokRelayCheckbox).check();
    await pageA.getByTestId(TEST_IDS.byokSaveBtn).click();
    await expect(modal).toHaveCount(0);

    await pageA.getByTestId(TEST_IDS.byokOpenModalBtn).click();
    await expect(pageA.getByTestId(TEST_IDS.byokModelInput)).toHaveValue(
      "nokeepai/Qwen4-35B-A3B-Unbound-GGUF:Q4_K_M"
    );
    await pageA.keyboard.press("Escape");
    await expect(modal).toHaveCount(0);

    // Guest Page B submits Turn 1 with Enter key -> completes cleanly (not stuck in CLAIMED)
    await expect(pageB.getByTestId(TEST_IDS.aiRelayBanner)).toBeVisible();
    await pageB.getByTestId(TEST_IDS.aiPromptInput).fill("Inspect index.ts");
    await pageB.getByTestId(TEST_IDS.aiPromptInput).press("Enter");
    await expect(pageB.getByTestId(TEST_IDS.aiChatMessages)).toContainText(
      "Turn 1 answer."
    );
    await expect(pageB.getByTestId(TEST_IDS.aiChatMessages)).not.toContainText(
      "claimed"
    );

    // Guest Page B submits Turn 2 -> server receives Turn 1 history
    await pageB.getByTestId(TEST_IDS.aiPromptInput).fill("Follow up question");
    await pageB.getByTestId(TEST_IDS.aiPromptInput).press("Enter");
    await expect(pageB.getByTestId(TEST_IDS.aiChatMessages)).toContainText(
      "Turn 2 remembered Turn 1."
    );
    expect(capturedChatBodies[1].messages.map((m) => m.content)).toEqual(
      expect.arrayContaining(["Inspect index.ts", "Turn 1 answer.", "Follow up question"])
    );

    // Turn 3 Stop button aborts streaming cleanly
    await pageB.getByTestId(TEST_IDS.aiPromptInput).fill("Slow request");
    await pageB.getByTestId(TEST_IDS.aiPromptInput).press("Enter");
    await expect(pageA.getByTestId(TEST_IDS.aiStopStreamBtn)).toBeVisible();
    await pageA.getByTestId(TEST_IDS.aiStopStreamBtn).click();
    await expect(pageA.getByTestId(TEST_IDS.aiChatMessages)).toContainText(
      "aborted"
    );

    await ctxA.close();
    await ctxB.close();
  });
});
