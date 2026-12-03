import { authorizeRequest } from "@/lib/session";
import { guestStats, guestsPolicy } from "@/modules/guests";
import { errorResponse, ok } from "@/platform/http";
import { createRequestId } from "@/platform/request-id";

const headers = { "Cache-Control": "no-store" };

/** GET /api/v1/guests/stats: households and people by side, RSVPs per event (Admin, Manager). */
export async function GET() {
  const requestId = createRequestId();
  try {
    const { ctx } = await authorizeRequest(guestsPolicy, "guests.stats");
    return ok(await guestStats(ctx), { requestId, headers });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
