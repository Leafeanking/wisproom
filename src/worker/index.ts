import { routePartykitRequest } from "partyserver";
import { InterviewRoom } from "./room-do";
import {
  isAllowedPartyOrigin,
  PARENT_CSP,
  SANDBOX_CSP,
  withSecurityHeaders,
} from "./security";

export { InterviewRoom };

const VALID_ROOM_NAME_RE = /^[A-Za-z0-9_-]{21}$/;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const rejectInvalidRoom = (
      req: Request,
      lobby: { name: string }
    ): Response | void => {
      if (!isAllowedPartyOrigin(req.url, req.headers.get("Origin"))) {
        return new Response("Forbidden origin", { status: 403 });
      }
      if (!VALID_ROOM_NAME_RE.test(lobby.name)) {
        return new Response("Invalid room ID", { status: 400 });
      }
    };

    const partyResponse = await routePartykitRequest(request, env, {
      onBeforeConnect: rejectInvalidRoom,
      onBeforeRequest: rejectInvalidRoom,
    });
    if (partyResponse) {
      return partyResponse;
    }

    const url = new URL(request.url);
    if (env.ASSETS) {
      const assetResponse = await env.ASSETS.fetch(request);
      if (url.pathname.startsWith("/sandbox/")) {
        return withSecurityHeaders(assetResponse, SANDBOX_CSP);
      }
      return withSecurityHeaders(assetResponse, PARENT_CSP);
    }

    return new Response("Not Found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
