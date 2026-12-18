import { describe, expect, it } from "vitest";
import { extractPythonSymbols } from "../../src/client/intel/jedi-provider";

describe("Python Symbol Extraction for Completions", () => {
  it("extracts simple, annotated, tuple-unpacked, augmented, and walrus variable bindings", () => {
    const code = [
      "total_budget = 100",
      "user_name: str = 'Ada'",
      "left_val, right_val = 1, 2",
      "total_budget += 25",
      "if (found_match := len(user_name)) > 0:",
      "    pass",
    ].join("\n");

    const result = extractPythonSymbols(code);
    expect(result.variables).toEqual(
      expect.arrayContaining([
        "total_budget",
        "user_name",
        "left_val",
        "right_val",
        "found_match",
      ])
    );
  });

  it("extracts functions, async functions, methods, parameters, and classes", () => {
    const code = [
      "class OrderProcessor:",
      "    def process_order(self, order_id: int, items: dict[str, int] = {}, /, *extra_args, flag: bool = True, **meta_kwargs):",
      "        local_total = order_id",
      "        return local_total",
      "",
      "async def fetch_records(batch_size: int = 10):",
      "    return []",
    ].join("\n");

    const result = extractPythonSymbols(code);
    expect(result.classes).toEqual(["OrderProcessor"]);
    expect(result.functions).toEqual(["fetch_records", "process_order"]);
    expect(result.variables).toEqual(
      expect.arrayContaining([
        "self",
        "order_id",
        "items",
        "extra_args",
        "flag",
        "meta_kwargs",
        "local_total",
        "batch_size",
      ])
    );
  });

  it("extracts for-loop targets, with/except aliases, and import bindings", () => {
    const code = [
      "import os, json as json_lib, urllib.parse",
      "from collections import defaultdict, Counter as ItemCounter",
      "for idx, row_item in enumerate([]):",
      "    pass",
      "with open('data.txt') as file_handle:",
      "    pass",
      "try:",
      "    pass",
      "except ValueError as val_err:",
      "    pass",
    ].join("\n");

    const result = extractPythonSymbols(code);
    expect(result.variables).toEqual(
      expect.arrayContaining([
        "os",
        "json_lib",
        "urllib",
        "defaultdict",
        "ItemCounter",
        "idx",
        "row_item",
        "file_handle",
        "val_err",
      ])
    );
    expect(result.variables).not.toContain("json");
    expect(result.variables).not.toContain("Counter");
  });

  it("ignores comments, excludes reserved keywords, and does not duplicate functions/classes in variables", () => {
    const code = [
      "# commented_var = 42",
      "valid_var = True # inline_comment_var = 99",
      "def helper_fn(arg_one):",
      "    helper_fn = arg_one",
      "    return None",
      "class DataNode:",
      "    pass",
      "DataNode = DataNode",
    ].join("\n");

    const result = extractPythonSymbols(code);
    expect(result.functions).toEqual(["helper_fn"]);
    expect(result.classes).toEqual(["DataNode"]);
    expect(result.variables).toContain("valid_var");
    expect(result.variables).toContain("arg_one");

    expect(result.variables).not.toContain("commented_var");
    expect(result.variables).not.toContain("inline_comment_var");
    expect(result.variables).not.toContain("True");
    expect(result.variables).not.toContain("None");
    expect(result.variables).not.toContain("return");
    expect(result.variables).not.toContain("helper_fn");
    expect(result.variables).not.toContain("DataNode");
  });
});
