import {
  ExecutionCancelledError,
  ExecutionTimeoutError,
} from "../../../shared/contracts";

export interface WorkerLike {
  postMessage(message: unknown): void;
  terminate(): void;
  addEventListener(type: string, listener: (event: MessageEvent) => void): void;
  removeEventListener(
    type: string,
    listener: (event: MessageEvent) => void
  ): void;
}

export class StandbyWorkerPool<TReq, TRes> {
  private readonly factory: () => WorkerLike;
  private readonly timeoutMs: number;
  private activeWorker: WorkerLike | null = null;
  private standbyWorker: WorkerLike | null = null;
  private activeAbort: ((reason: Error) => void) | null = null;
  private disposed = false;

  constructor(factory: () => WorkerLike, timeoutMs: number) {
    this.factory = factory;
    this.timeoutMs = timeoutMs;
  }

  private ensureWorkers(): WorkerLike {
    if (!this.activeWorker) {
      this.activeWorker = this.standbyWorker ?? this.factory();
      this.standbyWorker = null;
    }
    if (!this.standbyWorker) {
      this.standbyWorker = this.factory();
    }
    return this.activeWorker;
  }

  private promoteStandby(): void {
    const oldActive = this.activeWorker;
    if (oldActive) {
      try {
        oldActive.terminate();
      } catch {
        // Ignore termination errors
      }
    }
    this.activeWorker = this.standbyWorker ?? (this.disposed ? null : this.factory());
    this.standbyWorker = this.disposed ? null : this.factory();
  }

  async execute(payload: TReq): Promise<TRes> {
    if (this.disposed) {
      throw new Error("StandbyWorkerPool has been disposed");
    }

    const worker = this.ensureWorkers();

    return new Promise<TRes>((resolve, reject) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | null = null;

      const cleanup = () => {
        if (timer !== null) {
          clearTimeout(timer);
          timer = null;
        }
        if (this.activeAbort === abortFn) {
          this.activeAbort = null;
        }
        worker.removeEventListener("message", onMessage);
        worker.removeEventListener("error", onError);
      };

      const abortFn = (reason: Error) => {
        if (settled) return;
        settled = true;
        cleanup();
        this.promoteStandby();
        reject(reason);
      };
      this.activeAbort = abortFn;

      const onMessage = (event: MessageEvent) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(event.data as TRes);
      };

      const onError = (event: MessageEvent) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(
          event instanceof ErrorEvent && event.error
            ? event.error
            : new Error("Worker execution error")
        );
      };

      timer = setTimeout(() => {
        abortFn(new ExecutionTimeoutError());
      }, this.timeoutMs);

      worker.addEventListener("message", onMessage);
      worker.addEventListener("error", onError);
      worker.postMessage(payload);
    });
  }

  cancelActive(reason: Error = new ExecutionCancelledError()): boolean {
    if (!this.activeAbort) return false;
    this.activeAbort(reason);
    return true;
  }

  dispose(): void {
    this.disposed = true;
    if (this.activeAbort) {
      this.activeAbort(new ExecutionCancelledError());
    }
    if (this.activeWorker) {
      try {
        this.activeWorker.terminate();
      } catch {
        // Ignore
      }
      this.activeWorker = null;
    }
    if (this.standbyWorker) {
      try {
        this.standbyWorker.terminate();
      } catch {
        // Ignore
      }
      this.standbyWorker = null;
    }
  }
}
