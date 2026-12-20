import { qrUploadPage } from "@/modules/gallery";
import { AppError } from "@/platform/errors";
import { errorResponse, ok } from "@/platform/http";
import {
  clientIp,
  enforceRateLimit,
  PUBLIC_RATE_LIMIT,
} from "@/platform/rate-limit";
import { createRequestId } from "@/platform/request-id";

const headers = {
  "Cache-Control": "no-store",
  // The token is the credential: never send it on to another site.
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex",
};

/**
 * GET /api/v1/public/u/{eventToken}: the event name and wedding title for
 * the QR upload page, with no login (API Design "Public endpoints"). An
 * unknown or replaced QR code is 404 NOT_FOUND.
 */
export async function GET(
  request: Request,
  { params }: RouteContext<"/api/v1/public/u/[eventToken]">,
) {
  const requestId = createRequestId();
  try {
    await enforceRateLimit(
      `public:ip:${clientIp(request.headers)}`,
      PUBLIC_RATE_LIMIT,
    );
    const page = await qrUploadPage((await params).eventToken);
    if (!page) {
      throw new AppError(
        "NOT_FOUND",
        404,
        "This QR code isn't valid any more.",
      );
    }
    return ok(page, { requestId, headers });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
