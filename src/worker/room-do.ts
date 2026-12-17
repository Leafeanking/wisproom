import { DurableObject } from "cloudflare:workers";

export class InterviewRoom extends DurableObject<Env> {
  async fetch(_request: Request): Promise<Response> {
    return new Response("Not Implemented", { status: 501 });
  }

  async alarm(): Promise<void> {
    // Red-phase stub
  }
}
