import {
  NotImplementedError,
  type PostgresResultTable,
} from "../../../shared/contracts";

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
  constructor(_adapterFactory: () => Promise<PgliteAdapter>) {}

  async runQuery(_params: {
    schemaSql: string;
    querySql: string;
  }): Promise<
    PostgresResultTable & { durationMs: number; usedCachedSnapshot: boolean }
  > {
    throw new NotImplementedError("PostgresResetCoordinator.runQuery");
  }
}
