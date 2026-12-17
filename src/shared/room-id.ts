import { NotImplementedError } from "./contracts";

export function generateRoomId(): string {
  throw new NotImplementedError("generateRoomId");
}

export function parseRoomPath(_pathname: string): string | null {
  throw new NotImplementedError("parseRoomPath");
}
