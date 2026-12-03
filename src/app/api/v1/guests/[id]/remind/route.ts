import { authorizeRequest } from "@/lib/session";
import { invitationsPolicy, sendReminder } from "@/modules/invitations";
import { errorResponse, ok } from "@/platform/http";
import { requireCsrfHeader } from "@/platform/request";
import { createRequestId } from "@/platform/request-id";

const headers = { "Cache-Control": "no-store" };

/**
 * POST /api/v1/guests/{id}/remind (API Design "Invitations"). Emails a reminder to a household still Pending (Admin, Manager): 202. 409 REMINDER_TOO_SOON within 3 days of the last.
 */
export async function POST(
  request: Request,
  { params }: RouteContext<"/api/v1/guests/[id]/remind">,
) {
  const requestId = createRequestId();
  try {
    requireCsrfHeader(request);
    const { ctx } = await authorizeRequest(
      invitationsPolicy,
      "invitations.send",
    );
    const { id } = await params;
    return ok(await sendReminder(ctx, id), { requestId, headers, status: 202 });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
