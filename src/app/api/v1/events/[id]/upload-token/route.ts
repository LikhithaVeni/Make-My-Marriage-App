import { authorizeRequest } from "@/lib/session";
import { eventsPolicy, regenerateUploadToken } from "@/modules/events";
import { errorResponse, ok } from "@/platform/http";
import { requireCsrfHeader } from "@/platform/request";
import { createRequestId } from "@/platform/request-id";

const headers = { "Cache-Control": "no-store" };

/**
 * POST /api/v1/events/{id}/upload-token (Admin): replaces the event's photo
 * upload QR code; printed copies of the old one stop working (API Design
 * "Events").
 */
export async function POST(
  request: Request,
  { params }: RouteContext<"/api/v1/events/[id]/upload-token">,
) {
  const requestId = createRequestId();
  try {
    requireCsrfHeader(request);
    const { ctx } = await authorizeRequest(eventsPolicy, "events.uploadQr");
    return ok(await regenerateUploadToken(ctx, (await params).id), {
      requestId,
      headers,
    });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
