import { authorizeRequest } from "@/lib/session";
import { invitationsPolicy, sendInvitation } from "@/modules/invitations";
import { errorResponse, ok } from "@/platform/http";
import { requireCsrfHeader } from "@/platform/request";
import { createRequestId } from "@/platform/request-id";

const headers = { "Cache-Control": "no-store" };

/**
 * POST /api/v1/guests/{id}/invite (API Design "Invitations"). Emails the household its invitation (Admin, Manager): 202, status Sent. 400 when it has no email.
 */
export async function POST(
  request: Request,
  { params }: RouteContext<"/api/v1/guests/[id]/invite">,
) {
  const requestId = createRequestId();
  try {
    requireCsrfHeader(request);
    const { ctx } = await authorizeRequest(
      invitationsPolicy,
      "invitations.send",
    );
    const { id } = await params;
    return ok(await sendInvitation(ctx, id), {
      requestId,
      headers,
      status: 202,
    });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
