import { NotImplementedError } from "../../../shared/contracts";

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
  constructor(_factory: () => WorkerLike, _timeoutMs: number) {}

  async execute(_payload: TReq): Promise<TRes> {
    throw new NotImplementedError("StandbyWorkerPool.execute");
  }

  dispose(): void {
    throw new NotImplementedError("StandbyWorkerPool.dispose");
  }
}
