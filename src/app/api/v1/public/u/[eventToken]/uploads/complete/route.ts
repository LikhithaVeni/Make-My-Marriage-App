import { completeQrUploads, completeUploadsSchema } from "@/modules/gallery";
import { errorResponse, ok } from "@/platform/http";
import {
  clientIp,
  enforceRateLimit,
  PUBLIC_RATE_LIMIT,
} from "@/platform/rate-limit";
import { parseJsonBody, requireCsrfHeader } from "@/platform/request";
import { createRequestId } from "@/platform/request-id";

const headers = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex",
};

/**
 * POST /api/v1/public/u/{eventToken}/uploads/complete: confirm QR uploads
 * once their files are in storage (API Design "Uploads by guests and QR").
 */
export async function POST(
  request: Request,
  { params }: RouteContext<"/api/v1/public/u/[eventToken]/uploads/complete">,
) {
  const requestId = createRequestId();
  try {
    requireCsrfHeader(request);
    await enforceRateLimit(
      `public:ip:${clientIp(request.headers)}`,
      PUBLIC_RATE_LIMIT,
    );
    const input = await parseJsonBody(request, completeUploadsSchema);
    return ok(await completeQrUploads((await params).eventToken, input), {
      requestId,
      headers,
    });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
