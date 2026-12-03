import { authorizeRequest } from "@/lib/session";
import {
  invitationsPolicy,
  whatsappInvitation,
  whatsappSchema,
} from "@/modules/invitations";
import { errorResponse, ok } from "@/platform/http";
import { parseJsonBody, requireCsrfHeader } from "@/platform/request";
import { createRequestId } from "@/platform/request-id";

const headers = { "Cache-Control": "no-store" };

/**
 * POST /api/v1/guests/{id}/whatsapp (API Design "Invitations"; Admin,
 * Manager): a wa.me link with the invitation, or `{ "type": "REMINDER" }`,
 * typed in. An invitation marks the household Sent by WhatsApp.
 */
export async function POST(
  request: Request,
  { params }: RouteContext<"/api/v1/guests/[id]/whatsapp">,
) {
  const requestId = createRequestId();
  try {
    requireCsrfHeader(request);
    const { ctx } = await authorizeRequest(
      invitationsPolicy,
      "invitations.send",
    );
    // The body is optional: no body means the invitation.
    const input =
      request.headers.get("content-length") === "0" || !request.body
        ? whatsappSchema.parse({})
        : await parseJsonBody(request, whatsappSchema);
    const { id } = await params;
    return ok(await whatsappInvitation(ctx, id, input.type), {
      requestId,
      headers,
    });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
