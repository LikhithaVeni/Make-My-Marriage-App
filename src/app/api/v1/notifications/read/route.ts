import { authorizeRequest } from "@/lib/session";
import {
  markNotificationsRead,
  markReadSchema,
  notificationsPolicy,
} from "@/modules/notifications";
import { errorResponse, ok } from "@/platform/http";
import { parseJsonBody, requireCsrfHeader } from "@/platform/request";
import { createRequestId } from "@/platform/request-id";

const headers = { "Cache-Control": "no-store" };

/** POST /api/v1/notifications/read: `{ ids }` or `{ all: true }` (API Design). */
export async function POST(request: Request) {
  const requestId = createRequestId();
  try {
    requireCsrfHeader(request);
    const { ctx } = await authorizeRequest(
      notificationsPolicy,
      "notifications.read",
    );
    const input = await parseJsonBody(request, markReadSchema);
    return ok(await markNotificationsRead(ctx, input), { requestId, headers });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
