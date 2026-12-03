import { authorizeRequest } from "@/lib/session";
import { bulkEvents, bulkEventsSchema, guestsPolicy } from "@/modules/guests";
import { errorResponse, ok } from "@/platform/http";
import { parseJsonBody, requireCsrfHeader } from "@/platform/request";
import { createRequestId } from "@/platform/request-id";

const headers = { "Cache-Control": "no-store" };

/**
 * POST /api/v1/guests/bulk-events: add many households to events or take
 * them off (Admin, Manager). Returns `{ updated, skipped }` (decision 80).
 */
export async function POST(request: Request) {
  const requestId = createRequestId();
  try {
    requireCsrfHeader(request);
    const { ctx } = await authorizeRequest(guestsPolicy, "guests.bulkEvents");
    const input = await parseJsonBody(request, bulkEventsSchema);
    return ok(await bulkEvents(ctx, input), { requestId, headers });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
