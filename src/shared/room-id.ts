import { nanoid } from "nanoid";
import { ROOM_ID_LENGTH, ROOM_URL_REGEX } from "./contracts";

export function generateRoomId(): string {
  return nanoid(ROOM_ID_LENGTH);
}

export function parseRoomPath(pathname: string): string | null {
  const match = ROOM_URL_REGEX.exec(pathname);
  return match ? match[1] : null;
}

export function parseRoomInput(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (trimmed.length === 0) return null;

  if (/^[A-Za-z0-9_-]{21}$/.test(trimmed) && trimmed.length === ROOM_ID_LENGTH) {
    return trimmed;
  }

  const direct = parseRoomPath(trimmed);
  if (direct) return direct;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parseRoomPath(parsed.pathname);
    }
  } catch {
    return null;
  }

  return null;
}
