import type { PostgresResultTable } from "../../../shared/contracts";
import { hashContent } from "../../yjs/staged-diff";

export interface PgliteAdapter {
  exec(sql: string): Promise<{
    columns: string[];
    rows: Array<Array<string | number | boolean | null>>;
    affectedRows?: number;
  }>;
  dumpSnapshot(): Promise<Uint8Array | Blob>;
  restoreSnapshot(snapshot: Uint8Array | Blob): Promise<void>;
}

export class PostgresResetCoordinator {
  private readonly adapterFactory: () => Promise<PgliteAdapter>;
  private adapter: PgliteAdapter | null = null;
  private cachedSchemaHash: string | null = null;
  private cachedSnapshot: Uint8Array | Blob | null = null;

  constructor(adapterFactory: () => Promise<PgliteAdapter>) {
    this.adapterFactory = adapterFactory;
  }

  async runQuery(params: {
    schemaSql: string;
    querySql: string;
  }): Promise<
    PostgresResultTable & { durationMs: number; usedCachedSnapshot: boolean }
  > {
    const startedAt = performance.now();
    const schemaHash = hashContent(params.schemaSql);
    let usedCachedSnapshot = false;

    if (
      this.adapter &&
      this.cachedSnapshot !== null &&
      this.cachedSchemaHash === schemaHash
    ) {
      await this.adapter.restoreSnapshot(this.cachedSnapshot);
      usedCachedSnapshot = true;
    } else {
      this.adapter = await this.adapterFactory();
      if (params.schemaSql.trim().length > 0) {
        await this.adapter.exec(params.schemaSql);
      }
      this.cachedSnapshot = await this.adapter.dumpSnapshot();
      this.cachedSchemaHash = schemaHash;
    }

    const result = await this.adapter.exec(params.querySql);
    const durationMs = Math.max(1, Math.round(performance.now() - startedAt));

    return {
      columns: result.columns,
      rows: result.rows,
      ...(result.affectedRows !== undefined
        ? { affectedRows: result.affectedRows }
        : {}),
      durationMs,
      usedCachedSnapshot,
    };
  }
}
