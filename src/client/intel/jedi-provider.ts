import type * as monaco from "monaco-editor";

let registered = false;

const PYTHON_KEYWORDS = [
  "def",
  "class",
  "import",
  "from",
  "return",
  "if",
  "elif",
  "else",
  "for",
  "while",
  "try",
  "except",
  "finally",
  "with",
  "as",
  "yield",
  "async",
  "await",
  "lambda",
  "print",
  "len",
  "range",
  "enumerate",
  "zip",
  "isinstance",
];

export interface ExtractedPythonSymbols {
  functions: string[];
  classes: string[];
  variables: string[];
}

const PYTHON_RESERVED = new Set([
  ...PYTHON_KEYWORDS,
  "True",
  "False",
  "None",
  "and",
  "or",
  "not",
  "in",
  "is",
  "pass",
  "break",
  "continue",
  "global",
  "nonlocal",
  "del",
  "assert",
  "raise",
  "match",
  "case",
]);

const VALID_IDENTIFIER_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

function addValidIdentifier(target: Set<string>, raw: string): void {
  const name = raw.trim();
  if (!name || PYTHON_RESERVED.has(name)) return;
  if (VALID_IDENTIFIER_RE.test(name)) {
    target.add(name);
  }
}

function stripPythonComments(code: string): string {
  const lines = code.split(/\r?\n/);
  const cleaned: string[] = [];

  for (const line of lines) {
    if (line.trimStart().startsWith("#")) {
      cleaned.push("");
      continue;
    }
    let quote: "'" | '"' | null = null;
    let escaped = false;
    let cutIndex = line.length;

    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === "\\" && quote !== null) {
        escaped = true;
        continue;
      }
      if (ch === "'" || ch === '"') {
        if (quote === null) {
          quote = ch;
        } else if (quote === ch) {
          quote = null;
        }
        continue;
      }
      if (ch === "#" && quote === null) {
        cutIndex = i;
        break;
      }
    }
    cleaned.push(line.slice(0, cutIndex));
  }

  return cleaned.join("\n");
}

function splitTopLevelCommas(input: string): string[] {
  const parts: string[] = [];
  let current = "";
  let depth = 0;
  let quote: "'" | '"' | null = null;
  let escaped = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }
    if (ch === "\\" && quote !== null) {
      current += ch;
      escaped = true;
      continue;
    }
    if (ch === "'" || ch === '"') {
      if (quote === null) quote = ch;
      else if (quote === ch) quote = null;
      current += ch;
      continue;
    }
    if (quote === null) {
      if (ch === "(" || ch === "[" || ch === "{") depth++;
      else if ((ch === ")" || ch === "]" || ch === "}") && depth > 0) depth--;
      else if (ch === "," && depth === 0) {
        parts.push(current);
        current = "";
        continue;
      }
    }
    current += ch;
  }
  if (current.trim()) {
    parts.push(current);
  }
  return parts;
}

function extractParamNames(paramList: string, variables: Set<string>): void {
  for (const rawParam of splitTopLevelCommas(paramList)) {
    const trimmed = rawParam.trim();
    if (!trimmed || trimmed === "/" || trimmed === "*") continue;

    // Strip default value (`= ...`) and type annotation (`: ...`)
    const beforeDefault = trimmed.split("=")[0] ?? "";
    const beforeAnnotation = beforeDefault.split(":")[0] ?? "";
    const name = beforeAnnotation.trim().replace(/^\*{1,2}/, "");
    addValidIdentifier(variables, name);
  }
}

export function extractPythonSymbols(code: string): ExtractedPythonSymbols {
  const clean = stripPythonComments(code);
  const functions = new Set<string>();
  const classes = new Set<string>();
  const variables = new Set<string>();

  for (const match of clean.matchAll(
    /^\s*(?:async\s+)?def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]*)\)/gm
  )) {
    addValidIdentifier(functions, match[1]);
    extractParamNames(match[2], variables);
  }

  for (const match of clean.matchAll(/^\s*class\s+([A-Za-z_][A-Za-z0-9_]*)/gm)) {
    addValidIdentifier(classes, match[1]);
  }

  for (const match of clean.matchAll(
    /^\s*([A-Za-z_][A-Za-z0-9_]*(?:\s*,\s*[A-Za-z_][A-Za-z0-9_]*)*)\s*(?::[^=\n]+)?(?:[+\-*/%&|^]?=|\/\/=|\*\*=|<<=|>>=)(?!=)/gm
  )) {
    for (const target of match[1].split(",")) {
      addValidIdentifier(variables, target);
    }
  }

  for (const match of clean.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\s*:=/g)) {
    addValidIdentifier(variables, match[1]);
  }

  for (const match of clean.matchAll(
    /\bfor\s+([A-Za-z_][A-Za-z0-9_]*(?:\s*,\s*[A-Za-z_][A-Za-z0-9_]*)*)\s+in\b/g
  )) {
    for (const target of match[1].split(",")) {
      addValidIdentifier(variables, target);
    }
  }

  for (const match of clean.matchAll(/\bas\s+([A-Za-z_][A-Za-z0-9_]*)/g)) {
    addValidIdentifier(variables, match[1]);
  }

  for (const match of clean.matchAll(/^\s*import\s+([^\n;]+)/gm)) {
    for (const item of match[1].split(",")) {
      const asMatch = item.match(/\bas\s+([A-Za-z_][A-Za-z0-9_]*)/);
      if (asMatch) {
        addValidIdentifier(variables, asMatch[1]);
      } else {
        const rootModule = item.trim().split(".")[0] ?? "";
        addValidIdentifier(variables, rootModule);
      }
    }
  }

  for (const match of clean.matchAll(
    /^\s*from\s+\S+\s+import\s+\(?([^)\n;]+)\)?/gm
  )) {
    for (const item of match[1].split(",")) {
      const trimmed = item.trim();
      if (!trimmed || trimmed === "*") continue;
      const asMatch = trimmed.match(/\bas\s+([A-Za-z_][A-Za-z0-9_]*)/);
      if (asMatch) {
        addValidIdentifier(variables, asMatch[1]);
      } else {
        addValidIdentifier(variables, trimmed);
      }
    }
  }

  for (const fn of functions) {
    variables.delete(fn);
  }
  for (const cls of classes) {
    variables.delete(cls);
  }

  return {
    functions: Array.from(functions).sort(),
    classes: Array.from(classes).sort(),
    variables: Array.from(variables).sort(),
  };
}

export function registerPythonIntelProviders(monacoApi: typeof monaco): void {
  if (registered) return;
  registered = true;

  monacoApi.languages.registerCompletionItemProvider("python", {
    provideCompletionItems(model, position) {
      const word = model.getWordUntilPosition(position);
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      };

      const { variables, functions, classes } = extractPythonSymbols(
        model.getValue()
      );

      const suggestions: monaco.languages.CompletionItem[] = [
        ...variables.map((sym) => ({
          label: sym,
          kind: monacoApi.languages.CompletionItemKind.Variable,
          insertText: sym,
          sortText: `0_${sym}`,
          range,
        })),
        ...functions.map((sym) => ({
          label: sym,
          kind: monacoApi.languages.CompletionItemKind.Function,
          insertText: sym,
          sortText: `0_${sym}`,
          range,
        })),
        ...classes.map((sym) => ({
          label: sym,
          kind: monacoApi.languages.CompletionItemKind.Class,
          insertText: sym,
          sortText: `0_${sym}`,
          range,
        })),
        ...PYTHON_KEYWORDS.map((kw) => ({
          label: kw,
          kind: monacoApi.languages.CompletionItemKind.Keyword,
          insertText: kw,
          sortText: `1_${kw}`,
          range,
        })),
      ];

      return { suggestions };
    },
  });

  monacoApi.languages.registerHoverProvider("python", {
    provideHover(model, position) {
      const word = model.getWordAtPosition(position);
      if (!word) return null;
      if (PYTHON_KEYWORDS.includes(word.word)) {
        return {
          contents: [{ value: `Python built-in / keyword \`${word.word}\`` }],
        };
      }
      return null;
    },
  });
}
