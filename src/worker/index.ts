import { InterviewRoom } from "./room-do";

export { InterviewRoom };

export default {
  async fetch(_request: Request, _env: Env): Promise<Response> {
    return new Response("Not Implemented", { status: 501 });
  },
} satisfies ExportedHandler<Env>;
