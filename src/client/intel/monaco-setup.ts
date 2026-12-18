import * as monaco from "monaco-editor";
import editorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";
import jsonWorker from "monaco-editor/esm/vs/language/json/json.worker?worker";
import cssWorker from "monaco-editor/esm/vs/language/css/css.worker?worker";
import htmlWorker from "monaco-editor/esm/vs/language/html/html.worker?worker";
import tsWorker from "monaco-editor/esm/vs/language/typescript/ts.worker?worker";
import { REACT_MONACO_EXTRA_LIBS } from "./react-ambient-types";
import { registerEditorThemes } from "./monaco-themes";

let initialized = false;

export function ensureMonacoConfigured(): void {
  if (initialized) return;
  initialized = true;

  (
    self as unknown as {
      MonacoEnvironment?: {
        getWorker: (_workerId: string, label: string) => Worker;
      };
    }
  ).MonacoEnvironment = {
    getWorker(_workerId: string, label: string) {
      if (label === "json") return new jsonWorker();
      if (label === "css" || label === "scss" || label === "less") {
        return new cssWorker();
      }
      if (label === "html" || label === "handlebars" || label === "razor") {
        return new htmlWorker();
      }
      if (label === "typescript" || label === "javascript") {
        return new tsWorker();
      }
      return new editorWorker();
    },
  };

  const tsDefaults = monaco.languages.typescript.typescriptDefaults;
  tsDefaults.setEagerModelSync(true);
  tsDefaults.setCompilerOptions({
    target: monaco.languages.typescript.ScriptTarget.ESNext,
    module: monaco.languages.typescript.ModuleKind.ESNext,
    moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
    jsx: monaco.languages.typescript.JsxEmit.ReactJSX,
    esModuleInterop: true,
    allowSyntheticDefaultImports: true,
    allowJs: true,
    allowNonTsExtensions: true,
    strict: true,
    noEmit: true,
  });

  const jsDefaults = monaco.languages.typescript.javascriptDefaults;
  jsDefaults.setEagerModelSync(true);
  jsDefaults.setCompilerOptions({
    target: monaco.languages.typescript.ScriptTarget.ESNext,
    module: monaco.languages.typescript.ModuleKind.ESNext,
    moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
    jsx: monaco.languages.typescript.JsxEmit.ReactJSX,
    esModuleInterop: true,
    allowSyntheticDefaultImports: true,
    allowJs: true,
    allowNonTsExtensions: true,
    noEmit: true,
  });

  for (const lib of REACT_MONACO_EXTRA_LIBS) {
    tsDefaults.addExtraLib(lib.content, lib.filePath);
    jsDefaults.addExtraLib(lib.content, lib.filePath);
  }

  registerEditorThemes(monaco.editor);

  // Release Ctrl+Shift+R / Cmd+Shift+R from Monaco's default `editor.action.refactor`
  // so it never pops up "No refactorings available" and lets browser hard-reload work.
  monaco.editor.addKeybindingRules([
    {
      keybinding:
        monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyR,
      command: null,
    },
    {
      keybinding:
        monaco.KeyMod.WinCtrl | monaco.KeyMod.Shift | monaco.KeyCode.KeyR,
      command: null,
    },
  ]);
}

export function getMonacoLanguageForPath(path: string, fallback = "plaintext"): string {
  if (path.endsWith(".py")) return "python";
  if (path.endsWith(".ts") || path.endsWith(".tsx")) return "typescript";
  if (path.endsWith(".js") || path.endsWith(".jsx") || path.endsWith(".mjs")) {
    return "javascript";
  }
  if (path.endsWith(".sql")) return "sql";
  if (path.endsWith(".css")) return "css";
  if (path.endsWith(".html")) return "html";
  if (path.endsWith(".json")) return "json";
  if (path.endsWith(".md")) return "markdown";
  return fallback;
}
