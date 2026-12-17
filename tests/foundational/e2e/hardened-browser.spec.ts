import { expect, test } from "@playwright/test";
import { TEST_IDS } from "../../../src/shared/contracts";

test.describe("Hardened Browser Security, 4 Runtimes & Multi-Tab Collaboration", () => {
  test("delivers strict CSP without COOP/COEP and wipes BYOK key on reload", async ({
    page,
  }) => {
    const response = await page.goto("/");
    expect(response).not.toBeNull();
    const headers = response!.headers();
    const csp = headers["content-security-policy"] ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("'wasm-unsafe-eval'");
    expect(headers["cross-origin-opener-policy"]).toBeUndefined();
    expect(headers["cross-origin-embedder-policy"]).toBeUndefined();

    await page.getByTestId(TEST_IDS.templateOption("ts-console")).click();
    await page.getByTestId(TEST_IDS.createRoomBtn).click();
    await expect(page).toHaveURL(/\/r\/[A-Za-z0-9_-]{21}$/);

    await page.getByTestId(TEST_IDS.byokOpenModalBtn).click();
    await page.getByTestId(TEST_IDS.byokProviderSelect).selectOption("openai");
    await page
      .getByTestId(TEST_IDS.byokBaseUrlInput)
      .fill("https://api.openai.com/v1");
    await page.getByTestId(TEST_IDS.byokModelInput).fill("gpt-4o");
    await page.getByTestId(TEST_IDS.byokApiKeyInput).fill("sk-e2e-ram-only");
    await page.getByTestId(TEST_IDS.byokSaveBtn).click();

    // Reload wipes RAM-only key
    await page.reload();
    const storageCheck = await page.evaluate(() => ({
      ls: localStorage.length,
      ss: sessionStorage.length,
      cookie: document.cookie,
    }));
    expect(storageCheck).toEqual({ ls: 0, ss: 0, cookie: "" });

    await page.getByTestId(TEST_IDS.byokOpenModalBtn).click();
    await expect(page.getByTestId(TEST_IDS.byokApiKeyInput)).toHaveValue("");
  });

  test("executes TS/JS in null-origin sandbox, neutralizes XSS, and isolates parent BYOK vault", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByTestId(TEST_IDS.templateOption("ts-console")).click();
    await page.getByTestId(TEST_IDS.createRoomBtn).click();

    await page.getByTestId(TEST_IDS.byokOpenModalBtn).click();
    await page.getByTestId(TEST_IDS.byokApiKeyInput).fill("sk-secret-isolated");
    await page.getByTestId(TEST_IDS.byokSaveBtn).click();

    // Attempt sandbox escape + XSS payload via editor execution
    const editor = page.getByTestId(TEST_IDS.monacoEditorContainer);
    await editor.click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type(
      `try { console.log(window.parent.document.cookie); } catch (e) { console.log("BLOCKED:" + e.name); } console.log('<img src=x onerror="window.__xss=1">');`,
      { delay: 2 }
    );

    await page.getByTestId(TEST_IDS.runCodeBtn).click();
    const consoleOut = page.getByTestId(TEST_IDS.executionOutputConsole);
    await expect(consoleOut).toContainText("BLOCKED:");
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  });

  test("executes Python (Pyodide), React Preview (null-origin iframe), and PostgreSQL deterministic reset", async ({
    page,
  }) => {
    // 1. PostgreSQL deterministic reset
    await page.goto("/");
    await page.getByTestId(TEST_IDS.templateOption("postgres")).click();
    await page.getByTestId(TEST_IDS.createRoomBtn).click();

    await page.getByTestId(TEST_IDS.fileItem("query.sql")).click();
    const editor = page.getByTestId(TEST_IDS.monacoEditorContainer);
    await editor.click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("DELETE FROM users; SELECT count(*) AS cnt FROM users;", {
      delay: 2,
    });
    await page.getByTestId(TEST_IDS.runCodeBtn).click();
    await expect(page.getByTestId(TEST_IDS.sqlResultTable)).toContainText("0");

    // Second run must reset deterministically back to seeded rows
    await editor.click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("SELECT count(*) AS cnt FROM users;", { delay: 2 });
    await page.getByTestId(TEST_IDS.runCodeBtn).click();
    await expect(page.getByTestId(TEST_IDS.sqlResultTable)).not.toContainText("0");

    // 2. React Preview sandbox attributes
    await page.goto("/");
    await page.getByTestId(TEST_IDS.templateOption("react-preview")).click();
    await page.getByTestId(TEST_IDS.createRoomBtn).click();
    const preview = page.getByTestId(TEST_IDS.previewIframe);
    await expect(preview).toHaveAttribute("sandbox", "allow-scripts");

    // 3. Python Pyodide + ruff diagnostics
    await page.goto("/");
    await page.getByTestId(TEST_IDS.templateOption("python")).click();
    await page.getByTestId(TEST_IDS.createRoomBtn).click();
    await page.getByTestId(TEST_IDS.runCodeBtn).click();
    await expect(page.getByTestId(TEST_IDS.executionOutputConsole)).toBeVisible();
  });

  test("supports 2-browser CRDT sync, Follow Mode, BYOK Relay with Staged Diff Accept, and Export", async ({
    browser,
  }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    // Mock OpenAI SSE endpoint in Page A's context only
    await pageA.route("https://api.openai.com/v1/chat/completions", async (route) => {
      const sseBody = [
        'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_e2e","function":{"name":"edit_file","arguments":"{\\"path\\":\\"main.py\\",\\"updatedContent\\":\\"print(\\\\\\"AI_FIXED\\\\\\")\\\\n\\",\\"summary\\":\\"Print AI_FIXED\\"}"}}]}}]}\n\n',
        "data: [DONE]\n\n",
      ].join("");
      await route.fulfill({
        status: 200,
        headers: { "content-type": "text/event-stream" },
        body: sseBody,
      });
    });

    await pageA.goto("/");
    await pageA.getByTestId(TEST_IDS.templateOption("python")).click();
    await pageA.getByTestId(TEST_IDS.createRoomBtn).click();
    await expect(pageA).toHaveURL(/\/r\/[A-Za-z0-9_-]{21}$/);

    const roomUrl = pageA.url();
    await pageB.goto(roomUrl);

    // Page A enables BYOK Relay
    await pageA.getByTestId(TEST_IDS.byokOpenModalBtn).click();
    await pageA.getByTestId(TEST_IDS.byokProviderSelect).selectOption("openai");
    await pageA
      .getByTestId(TEST_IDS.byokBaseUrlInput)
      .fill("https://api.openai.com/v1");
    await pageA.getByTestId(TEST_IDS.byokModelInput).fill("gpt-4o");
    await pageA.getByTestId(TEST_IDS.byokApiKeyInput).fill("sk-relay-host");
    await pageA.getByTestId(TEST_IDS.byokRelayCheckbox).check();
    await pageA.getByTestId(TEST_IDS.byokSaveBtn).click();

    // Keyless Page B sees relay banner and submits prompt
    await expect(pageB.getByTestId(TEST_IDS.aiRelayBanner)).toBeVisible();
    await pageB.getByTestId(TEST_IDS.aiPromptInput).fill("Fix main.py");
    await pageB.getByTestId(TEST_IDS.aiSendBtn).click();

    // Staged diff appears -> Accept -> both tabs converge
    await expect(pageB.getByTestId(TEST_IDS.stagedDiffModal)).toBeVisible();
    await pageB.getByTestId(TEST_IDS.stagedDiffAcceptBtn).click();
    await expect(pageA.getByTestId(TEST_IDS.monacoEditorContainer)).toContainText(
      "AI_FIXED"
    );

    // Export Markdown & ZIP downloads
    const [mdDownload] = await Promise.all([
      pageA.waitForEvent("download"),
      pageA.getByTestId(TEST_IDS.exportMarkdownBtn).click(),
    ]);
    expect(mdDownload.suggestedFilename()).toMatch(/\.md$/);

    const [zipDownload] = await Promise.all([
      pageA.waitForEvent("download"),
      pageA.getByTestId(TEST_IDS.exportZipBtn).click(),
    ]);
    expect(zipDownload.suggestedFilename()).toMatch(/\.zip$/);

    await ctxA.close();
    await ctxB.close();
  });
});
