import { authorizeRequest } from "@/lib/session";
import { guestsPolicy, regenerateToken } from "@/modules/guests";
import { errorResponse, ok } from "@/platform/http";
import { requireCsrfHeader } from "@/platform/request";
import { createRequestId } from "@/platform/request-id";

const headers = { "Cache-Control": "no-store" };

/** POST /api/v1/guests/{id}/token: a new invitation link; the old one stops working (Admin). */
export async function POST(
  request: Request,
  { params }: RouteContext<"/api/v1/guests/[id]/token">,
) {
  const requestId = createRequestId();
  try {
    requireCsrfHeader(request);
    const { ctx } = await authorizeRequest(
      guestsPolicy,
      "guests.regenerateToken",
    );
    return ok(await regenerateToken(ctx, (await params).id), {
      requestId,
      headers,
    });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
