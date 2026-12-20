import { reserveQrUploads, reserveQrUploadsSchema } from "@/modules/gallery";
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
 * POST /api/v1/public/u/{eventToken}/uploads: reserve up to 20 uploads to
 * the event's guest album from its QR code, with no login (API Design
 * "Uploads by guests and QR"). 60 photos an hour per IP: 429 RATE_LIMITED.
 */
export async function POST(
  request: Request,
  { params }: RouteContext<"/api/v1/public/u/[eventToken]/uploads">,
) {
  const requestId = createRequestId();
  try {
    requireCsrfHeader(request);
    const ip = clientIp(request.headers);
    await enforceRateLimit(`public:ip:${ip}`, PUBLIC_RATE_LIMIT);
    const input = await parseJsonBody(request, reserveQrUploadsSchema);
    return ok(await reserveQrUploads((await params).eventToken, input, ip), {
      requestId,
      headers,
    });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
