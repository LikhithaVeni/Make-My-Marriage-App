import { rsvpSchema, submitRsvp } from "@/modules/invitations";
import { AppError } from "@/platform/errors";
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
 * PUT /api/v1/public/i/{token}/rsvp: the household answers for one or more
 * events, with no login (API Design "RSVP"; PRD key flow F6). Events left
 * out keep their answer. Returns the invitation as it now stands. Errors:
 * 400 VALIDATION_FAILED or COUNT_EXCEEDS_ALLOWED, 403 EVENT_NOT_INVITED,
 * 404 NOT_FOUND, 409 RSVP_CLOSED.
 */
export async function PUT(
  request: Request,
  { params }: RouteContext<"/api/v1/public/i/[token]/rsvp">,
) {
  const requestId = createRequestId();
  try {
    requireCsrfHeader(request);
    await enforceRateLimit(
      `public:ip:${clientIp(request.headers)}`,
      PUBLIC_RATE_LIMIT,
    );
    const { token } = await params;
    const input = await parseJsonBody(request, rsvpSchema);
    const invitation = await submitRsvp(token, input);
    if (!invitation) {
      throw new AppError("NOT_FOUND", 404, "This invitation link isn't valid.");
    }
    return ok(invitation, { requestId, headers });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
