import { authorizeRequest } from "@/lib/session";
import {
  bulkSend,
  bulkSendSchema,
  invitationsPolicy,
} from "@/modules/invitations";
import { errorResponse, ok } from "@/platform/http";
import { parseJsonBody, requireCsrfHeader } from "@/platform/request";
import { createRequestId } from "@/platform/request-id";

const headers = { "Cache-Control": "no-store" };

/**
 * POST /api/v1/invitations/bulk (Admin): `{ type: INVITE | REMINDER,
 * guestIds | filter }`. 202 with `{ jobId, matched, queued, withoutEmail,
 * skipped }` (API Design; decision 83).
 */
export async function POST(request: Request) {
  const requestId = createRequestId();
  try {
    requireCsrfHeader(request);
    const { ctx } = await authorizeRequest(
      invitationsPolicy,
      "invitations.bulk",
    );
    const input = await parseJsonBody(request, bulkSendSchema);
    return ok(await bulkSend(ctx, input), { requestId, headers, status: 202 });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
