import { authorizeRequest } from "@/lib/session";
import { emailQueue, invitationsPolicy } from "@/modules/invitations";
import { errorResponse, ok } from "@/platform/http";
import { createRequestId } from "@/platform/request-id";

const headers = { "Cache-Control": "no-store" };

/**
 * GET /api/v1/invitations/queue (Admin): the wedding's emails queued,
 * sent today and failed (API Design "Invitations").
 */
export async function GET() {
  const requestId = createRequestId();
  try {
    const { ctx } = await authorizeRequest(
      invitationsPolicy,
      "invitations.queue",
    );
    return ok(await emailQueue(ctx), { requestId, headers });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
