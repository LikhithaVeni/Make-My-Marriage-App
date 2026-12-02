import { authorizeRequest } from "@/lib/session";
import {
  deleteGuest,
  getGuest,
  guestsPolicy,
  updateGuest,
  updateGuestSchema,
} from "@/modules/guests";
import { errorResponse, noContent, ok } from "@/platform/http";
import { parseJsonBody, requireCsrfHeader } from "@/platform/request";
import { createRequestId } from "@/platform/request-id";

const headers = { "Cache-Control": "no-store" };

/** GET /api/v1/guests/{id}: the household with RSVPs and its link (Admin, Manager). */
export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/v1/guests/[id]">,
) {
  const requestId = createRequestId();
  try {
    const { ctx } = await authorizeRequest(guestsPolicy, "guests.view");
    return ok(await getGuest(ctx, (await params).id), { requestId, headers });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}

/** PATCH /api/v1/guests/{id}: edit details or invited events (Admin, Manager). */
export async function PATCH(
  request: Request,
  { params }: RouteContext<"/api/v1/guests/[id]">,
) {
  const requestId = createRequestId();
  try {
    requireCsrfHeader(request);
    const { ctx } = await authorizeRequest(guestsPolicy, "guests.update");
    const input = await parseJsonBody(request, updateGuestSchema);
    return ok(await updateGuest(ctx, (await params).id, input), {
      requestId,
      headers,
    });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}

/** DELETE /api/v1/guests/{id}: delete a household (Admin), 204. */
export async function DELETE(
  request: Request,
  { params }: RouteContext<"/api/v1/guests/[id]">,
) {
  const requestId = createRequestId();
  try {
    requireCsrfHeader(request);
    const { ctx } = await authorizeRequest(guestsPolicy, "guests.delete");
    await deleteGuest(ctx, (await params).id);
    return noContent({ requestId, headers });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
