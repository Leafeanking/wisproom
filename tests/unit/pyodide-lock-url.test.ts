import { describe, expect, it } from "vitest";
import {
  collectWorkspacePythonImportsSource,
  rewritePyodideLockfileUrls,
} from "../../src/client/runtimes/python/pyodide-lock-url";

describe("Pyodide Lockfile CDN Rewriting & Multi-File Import Collection", () => {
  it("rewrites relative wheel file_name values to versioned jsDelivr URLs while preserving metadata", () => {
    const raw = JSON.stringify({
      info: {
        abi_version: "2024_0",
        arch: "wasm32",
        platform: "emscripten_3_1_58",
        python: "3.12.7",
        version: "0.27.8",
      },
      packages: {
        numpy: {
          name: "numpy",
          version: "2.0.2",
          file_name: "numpy-2.0.2-cp312-cp312-pyodide_2024_0_wasm32.whl",
          sha256: "abc123",
          depends: ["python"],
          imports: ["numpy"],
        },
        alreadyAbsolute: {
          name: "alreadyAbsolute",
          version: "1.0.0",
          file_name: "https://cdn.jsdelivr.net/pyodide/v0.27.8/full/pkg.whl",
          sha256: "def456",
          depends: [],
          imports: ["alreadyAbsolute"],
        },
      },
    });

    const rewritten = rewritePyodideLockfileUrls(raw);
    const parsed = JSON.parse(rewritten) as {
      packages: Record<
        string,
        {
          file_name: string;
          sha256: string;
          depends: string[];
          imports: string[];
        }
      >;
    };

    expect(parsed.packages.numpy.file_name).toBe(
      "https://cdn.jsdelivr.net/pyodide/v0.27.8/full/numpy-2.0.2-cp312-cp312-pyodide_2024_0_wasm32.whl"
    );
    expect(parsed.packages.numpy.sha256).toBe("abc123");
    expect(parsed.packages.numpy.depends).toEqual(["python"]);
    expect(parsed.packages.numpy.imports).toEqual(["numpy"]);
    expect(parsed.packages.alreadyAbsolute.file_name).toBe(
      "https://cdn.jsdelivr.net/pyodide/v0.27.8/full/pkg.whl"
    );

    // Idempotent when applied twice
    expect(rewritePyodideLockfileUrls(rewritten)).toBe(rewritten);
  });

  it("concatenates only .py files when scanning workspace imports", () => {
    const combined = collectWorkspacePythonImportsSource([
      ["main.py", "from utils import run\nprint(run())"],
      ["utils.py", "import numpy as np\ndef run(): return np.array([1])"],
      ["README.md", "import pandas  # should be ignored"],
      ["notes.txt", "import scipy"],
    ]);

    expect(combined).toContain("from utils import run");
    expect(combined).toContain("import numpy as np");
    expect(combined).not.toContain("pandas");
    expect(combined).not.toContain("scipy");
  });
});
