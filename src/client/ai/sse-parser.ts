import { NotImplementedError } from "../../shared/contracts";

export interface SseEvent {
  event?: string;
  data: string;
}

export async function* parseSseStream(
  _stream: ReadableStream<Uint8Array>,
  _signal?: AbortSignal
): AsyncGenerator<SseEvent, void, unknown> {
  throw new NotImplementedError("parseSseStream");
}
