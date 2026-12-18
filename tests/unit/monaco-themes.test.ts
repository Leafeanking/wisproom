import { describe, expect, it, vi } from "vitest";
import {
  CUSTOM_MONACO_THEMES,
  DEFAULT_EDITOR_THEME,
  EDITOR_THEMES,
  isEditorThemeId,
  registerEditorThemes,
  type CustomEditorThemeId,
} from "../../src/client/intel/monaco-themes";

describe("Monaco Editor Color Themes", () => {
  it("provides curated dark and light themes with valid unique IDs", () => {
    expect(DEFAULT_EDITOR_THEME).toBe("vs-dark");

    const ids = EDITOR_THEMES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^[a-z0-9-]+$/);
      expect(isEditorThemeId(id)).toBe(true);
    }
    expect(isEditorThemeId("nonexistent-theme")).toBe(false);

    expect(ids).toContain("vs-dark");
    expect(ids).toContain("monokai");

    const lightIds = EDITOR_THEMES.filter((t) => t.group === "light").map(
      (t) => t.id
    );
    expect(lightIds.length).toBeGreaterThanOrEqual(3);
    expect(lightIds).toEqual(
      expect.arrayContaining(["vs", "github-light", "solarized-light", "one-light"])
    );
  });

  it("defines valid Monaco token rules (no #) and color hexes (with #) for all custom themes", () => {
    const customEntries = Object.entries(CUSTOM_MONACO_THEMES);
    expect(customEntries.length).toBe(10);

    for (const [id, theme] of customEntries) {
      const meta = EDITOR_THEMES.find((t) => t.id === id);
      expect(meta).toBeDefined();
      expect(theme.inherit).toBe(true);
      expect(theme.base).toBe(meta!.group === "light" ? "vs" : "vs-dark");

      expect(theme.rules.length).toBeGreaterThan(0);
      for (const rule of theme.rules) {
        if (rule.foreground !== undefined) {
          expect(rule.foreground).toMatch(/^[0-9a-fA-F]{6}$/);
        }
      }

      for (const [colorKey, colorVal] of Object.entries(theme.colors)) {
        expect(
          colorVal,
          `Invalid hex for ${id} -> ${colorKey}: ${colorVal}`
        ).toMatch(/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/);
      }
    }
  });

  it("registers all 10 custom themes via monacoApi.defineTheme", () => {
    const defineTheme = vi.fn();
    registerEditorThemes({ defineTheme });

    const expectedIds = Object.keys(CUSTOM_MONACO_THEMES) as CustomEditorThemeId[];
    expect(defineTheme).toHaveBeenCalledTimes(expectedIds.length);
    for (const id of expectedIds) {
      expect(defineTheme).toHaveBeenCalledWith(id, CUSTOM_MONACO_THEMES[id]);
    }
  });
});
