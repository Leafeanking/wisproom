import type * as monaco from "monaco-editor";

export type EditorThemeGroup = "dark" | "light";

export const DEFAULT_EDITOR_THEME = "vs-dark" as const;

export const EDITOR_THEMES = [
  { id: "vs-dark", label: "VS Dark", group: "dark" },
  { id: "monokai", label: "Monokai", group: "dark" },
  { id: "dracula", label: "Dracula", group: "dark" },
  { id: "one-dark", label: "One Dark", group: "dark" },
  { id: "github-dark", label: "GitHub Dark", group: "dark" },
  { id: "tokyo-night", label: "Tokyo Night", group: "dark" },
  { id: "nord", label: "Nord", group: "dark" },
  { id: "solarized-dark", label: "Solarized Dark", group: "dark" },
  { id: "vs", label: "VS Light", group: "light" },
  { id: "github-light", label: "GitHub Light", group: "light" },
  { id: "solarized-light", label: "Solarized Light", group: "light" },
  { id: "one-light", label: "One Light", group: "light" },
] as const;

export type EditorThemeId = (typeof EDITOR_THEMES)[number]["id"];
export type CustomEditorThemeId = Exclude<EditorThemeId, "vs-dark" | "vs">;

export interface EditorThemeOption {
  id: EditorThemeId;
  label: string;
  group: EditorThemeGroup;
}

interface ThemePaletteSpec {
  base: "vs-dark" | "vs";
  background: string;
  foreground: string;
  lineNumber: string;
  lineNumberActive: string;
  selection: string;
  inactiveSelection: string;
  lineHighlight: string;
  cursor: string;
  indentGuide: string;
  indentGuideActive: string;
  widgetBackground: string;
  widgetBorder: string;
  tokens: {
    comment: string;
    keyword: string;
    string: string;
    stringEscape: string;
    number: string;
    type: string;
    func: string;
    variable: string;
    operator: string;
    delimiter: string;
    tag: string;
    attribute: string;
    regexp: string;
  };
}

function stripHash(hex: string): string {
  return hex.startsWith("#") ? hex.slice(1) : hex;
}

function buildStandaloneTheme(
  spec: ThemePaletteSpec
): monaco.editor.IStandaloneThemeData {
  const { tokens } = spec;
  const fg = stripHash(spec.foreground);
  return {
    base: spec.base,
    inherit: true,
    rules: [
      { token: "", foreground: fg },
      { token: "comment", foreground: tokens.comment, fontStyle: "italic" },
      { token: "keyword", foreground: tokens.keyword },
      { token: "string", foreground: tokens.string },
      { token: "string.escape", foreground: tokens.stringEscape },
      { token: "string.key.json", foreground: tokens.tag },
      { token: "string.value.json", foreground: tokens.string },
      { token: "number", foreground: tokens.number },
      { token: "constant", foreground: tokens.number },
      { token: "type", foreground: tokens.type },
      { token: "type.identifier", foreground: tokens.type },
      { token: "class", foreground: tokens.type },
      { token: "identifier", foreground: fg },
      { token: "variable", foreground: tokens.variable },
      { token: "predefined", foreground: tokens.type },
      { token: "function", foreground: tokens.func },
      { token: "operator", foreground: tokens.operator },
      { token: "delimiter", foreground: tokens.delimiter },
      { token: "tag", foreground: tokens.tag },
      { token: "attribute.name", foreground: tokens.attribute },
      { token: "attribute.value", foreground: tokens.string },
      { token: "regexp", foreground: tokens.regexp },
    ],
    colors: {
      "editor.background": spec.background,
      "editor.foreground": spec.foreground,
      "editorLineNumber.foreground": spec.lineNumber,
      "editorLineNumber.activeForeground": spec.lineNumberActive,
      "editor.selectionBackground": spec.selection,
      "editor.inactiveSelectionBackground": spec.inactiveSelection,
      "editor.lineHighlightBackground": spec.lineHighlight,
      "editorCursor.foreground": spec.cursor,
      "editorIndentGuide.background1": spec.indentGuide,
      "editorIndentGuide.activeBackground1": spec.indentGuideActive,
      "editorWidget.background": spec.widgetBackground,
      "editorWidget.border": spec.widgetBorder,
    },
  };
}

const CUSTOM_THEME_SPECS: Record<CustomEditorThemeId, ThemePaletteSpec> = {
  monokai: {
    base: "vs-dark",
    background: "#272822",
    foreground: "#F8F8F2",
    lineNumber: "#90908A",
    lineNumberActive: "#F8F8F2",
    selection: "#49483E",
    inactiveSelection: "#3E3D32",
    lineHighlight: "#3E3D32",
    cursor: "#F8F8F0",
    indentGuide: "#3B3A32",
    indentGuideActive: "#75715E",
    widgetBackground: "#1E1F1C",
    widgetBorder: "#49483E",
    tokens: {
      comment: "75715E",
      keyword: "F92672",
      string: "E6DB74",
      stringEscape: "AE81FF",
      number: "AE81FF",
      type: "66D9EF",
      func: "A6E22E",
      variable: "F8F8F2",
      operator: "F92672",
      delimiter: "F8F8F2",
      tag: "F92672",
      attribute: "A6E22E",
      regexp: "E6DB74",
    },
  },
  dracula: {
    base: "vs-dark",
    background: "#282A36",
    foreground: "#F8F8F2",
    lineNumber: "#6272A4",
    lineNumberActive: "#F8F8F2",
    selection: "#44475A",
    inactiveSelection: "#383A4B",
    lineHighlight: "#44475A75",
    cursor: "#F8F8F2",
    indentGuide: "#3B3E4F",
    indentGuideActive: "#6272A4",
    widgetBackground: "#21222C",
    widgetBorder: "#44475A",
    tokens: {
      comment: "6272A4",
      keyword: "FF79C6",
      string: "F1FA8C",
      stringEscape: "FF79C6",
      number: "BD93F9",
      type: "8BE9FD",
      func: "50FA7B",
      variable: "F8F8F2",
      operator: "FF79C6",
      delimiter: "F8F8F2",
      tag: "FF79C6",
      attribute: "50FA7B",
      regexp: "FF5555",
    },
  },
  "one-dark": {
    base: "vs-dark",
    background: "#282C34",
    foreground: "#ABB2BF",
    lineNumber: "#4B5263",
    lineNumberActive: "#ABB2BF",
    selection: "#3E4451",
    inactiveSelection: "#333842",
    lineHighlight: "#2C313C",
    cursor: "#528BFF",
    indentGuide: "#3B4048",
    indentGuideActive: "#5C6370",
    widgetBackground: "#21252B",
    widgetBorder: "#3E4451",
    tokens: {
      comment: "5C6370",
      keyword: "C678DD",
      string: "98C379",
      stringEscape: "56B6C2",
      number: "D19A66",
      type: "E5C07B",
      func: "61AFEF",
      variable: "E06C75",
      operator: "56B6C2",
      delimiter: "ABB2BF",
      tag: "E06C75",
      attribute: "D19A66",
      regexp: "56B6C2",
    },
  },
  "github-dark": {
    base: "vs-dark",
    background: "#0D1117",
    foreground: "#E6EDF3",
    lineNumber: "#6E7681",
    lineNumberActive: "#E6EDF3",
    selection: "#264F78",
    inactiveSelection: "#1C324A",
    lineHighlight: "#161B22",
    cursor: "#58A6FF",
    indentGuide: "#21262D",
    indentGuideActive: "#484F58",
    widgetBackground: "#161B22",
    widgetBorder: "#30363D",
    tokens: {
      comment: "8B949E",
      keyword: "FF7B72",
      string: "A5D6FF",
      stringEscape: "79C0FF",
      number: "79C0FF",
      type: "FFA657",
      func: "D2A8FF",
      variable: "FFA657",
      operator: "FF7B72",
      delimiter: "E6EDF3",
      tag: "7EE787",
      attribute: "79C0FF",
      regexp: "7EE787",
    },
  },
  "tokyo-night": {
    base: "vs-dark",
    background: "#1A1B26",
    foreground: "#A9B1D6",
    lineNumber: "#3B4261",
    lineNumberActive: "#737AA2",
    selection: "#33467C",
    inactiveSelection: "#283457",
    lineHighlight: "#292E42",
    cursor: "#C0CAF5",
    indentGuide: "#292E42",
    indentGuideActive: "#3B4261",
    widgetBackground: "#16161E",
    widgetBorder: "#292E42",
    tokens: {
      comment: "565F89",
      keyword: "BB9AF7",
      string: "9ECE6A",
      stringEscape: "89DDFF",
      number: "FF9E64",
      type: "2AC3DE",
      func: "7AA2F7",
      variable: "C0CAF5",
      operator: "89DDFF",
      delimiter: "89DDFF",
      tag: "F7768E",
      attribute: "BB9AF7",
      regexp: "B4F9F8",
    },
  },
  nord: {
    base: "vs-dark",
    background: "#2E3440",
    foreground: "#D8DEE9",
    lineNumber: "#4C566A",
    lineNumberActive: "#D8DEE9",
    selection: "#434C5E",
    inactiveSelection: "#3B4252",
    lineHighlight: "#3B4252",
    cursor: "#D8DEE9",
    indentGuide: "#3B4252",
    indentGuideActive: "#4C566A",
    widgetBackground: "#242933",
    widgetBorder: "#3B4252",
    tokens: {
      comment: "616E88",
      keyword: "81A1C1",
      string: "A3BE8C",
      stringEscape: "EBCB8B",
      number: "B48EAD",
      type: "8FBCBB",
      func: "88C0D0",
      variable: "D8DEE9",
      operator: "81A1C1",
      delimiter: "ECEFF4",
      tag: "81A1C1",
      attribute: "8FBCBB",
      regexp: "EBCB8B",
    },
  },
  "solarized-dark": {
    base: "vs-dark",
    background: "#002B36",
    foreground: "#839496",
    lineNumber: "#586E75",
    lineNumberActive: "#93A1A1",
    selection: "#073642",
    inactiveSelection: "#04303B",
    lineHighlight: "#073642",
    cursor: "#93A1A1",
    indentGuide: "#073642",
    indentGuideActive: "#586E75",
    widgetBackground: "#00212B",
    widgetBorder: "#073642",
    tokens: {
      comment: "586E75",
      keyword: "859900",
      string: "2AA198",
      stringEscape: "CB4B16",
      number: "D33682",
      type: "B58900",
      func: "268BD2",
      variable: "839496",
      operator: "859900",
      delimiter: "93A1A1",
      tag: "268BD2",
      attribute: "93A1A1",
      regexp: "DC322F",
    },
  },
  "github-light": {
    base: "vs",
    background: "#FFFFFF",
    foreground: "#24292F",
    lineNumber: "#8C959F",
    lineNumberActive: "#24292F",
    selection: "#B6E3FF",
    inactiveSelection: "#DDF4FF",
    lineHighlight: "#F6F8FA",
    cursor: "#0969DA",
    indentGuide: "#D0D7DE",
    indentGuideActive: "#8C959F",
    widgetBackground: "#F6F8FA",
    widgetBorder: "#D0D7DE",
    tokens: {
      comment: "6E7781",
      keyword: "CF222E",
      string: "0A3069",
      stringEscape: "0550AE",
      number: "0550AE",
      type: "953800",
      func: "8250DF",
      variable: "953800",
      operator: "CF222E",
      delimiter: "24292F",
      tag: "116329",
      attribute: "0550AE",
      regexp: "116329",
    },
  },
  "solarized-light": {
    base: "vs",
    background: "#FDF6E3",
    foreground: "#657B83",
    lineNumber: "#93A1A1",
    lineNumberActive: "#586E75",
    selection: "#EEE8D5",
    inactiveSelection: "#F5EEDB",
    lineHighlight: "#EEE8D5",
    cursor: "#586E75",
    indentGuide: "#E6DFCB",
    indentGuideActive: "#93A1A1",
    widgetBackground: "#F5EEDB",
    widgetBorder: "#DDD6C1",
    tokens: {
      comment: "93A1A1",
      keyword: "859900",
      string: "2AA198",
      stringEscape: "CB4B16",
      number: "D33682",
      type: "B58900",
      func: "268BD2",
      variable: "657B83",
      operator: "859900",
      delimiter: "586E75",
      tag: "268BD2",
      attribute: "586E75",
      regexp: "DC322F",
    },
  },
  "one-light": {
    base: "vs",
    background: "#FAFAFA",
    foreground: "#383A42",
    lineNumber: "#9D9D9F",
    lineNumberActive: "#383A42",
    selection: "#E5E5E6",
    inactiveSelection: "#EDEDEE",
    lineHighlight: "#F0F0F1",
    cursor: "#526FFF",
    indentGuide: "#E5E5E6",
    indentGuideActive: "#A0A1A7",
    widgetBackground: "#F0F0F1",
    widgetBorder: "#DBDBDC",
    tokens: {
      comment: "A0A1A7",
      keyword: "A626A4",
      string: "50A14F",
      stringEscape: "0184BC",
      number: "986801",
      type: "C18401",
      func: "4078F2",
      variable: "E45649",
      operator: "0184BC",
      delimiter: "383A42",
      tag: "E45649",
      attribute: "986801",
      regexp: "0184BC",
    },
  },
};

export const CUSTOM_MONACO_THEMES: Record<
  CustomEditorThemeId,
  monaco.editor.IStandaloneThemeData
> = {
  monokai: buildStandaloneTheme(CUSTOM_THEME_SPECS.monokai),
  dracula: buildStandaloneTheme(CUSTOM_THEME_SPECS.dracula),
  "one-dark": buildStandaloneTheme(CUSTOM_THEME_SPECS["one-dark"]),
  "github-dark": buildStandaloneTheme(CUSTOM_THEME_SPECS["github-dark"]),
  "tokyo-night": buildStandaloneTheme(CUSTOM_THEME_SPECS["tokyo-night"]),
  nord: buildStandaloneTheme(CUSTOM_THEME_SPECS.nord),
  "solarized-dark": buildStandaloneTheme(CUSTOM_THEME_SPECS["solarized-dark"]),
  "github-light": buildStandaloneTheme(CUSTOM_THEME_SPECS["github-light"]),
  "solarized-light": buildStandaloneTheme(CUSTOM_THEME_SPECS["solarized-light"]),
  "one-light": buildStandaloneTheme(CUSTOM_THEME_SPECS["one-light"]),
};

const VALID_THEME_IDS = new Set<string>(EDITOR_THEMES.map((t) => t.id));

export function isEditorThemeId(value: string): value is EditorThemeId {
  return VALID_THEME_IDS.has(value);
}

export function registerEditorThemes(
  monacoApi: Pick<typeof monaco.editor, "defineTheme">
): void {
  for (const [themeId, themeData] of Object.entries(CUSTOM_MONACO_THEMES)) {
    monacoApi.defineTheme(themeId, themeData);
  }
}
