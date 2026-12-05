import { readSession } from "@/lib/session";
import { openInvitation } from "@/modules/invitations";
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
 * GET /api/v1/public/i/{token}: a household's invitation, with no login
 * (API Design "Public endpoints"). Records the first open, except for the
 * wedding's own organisers. An unknown link is 404 NOT_FOUND.
 */
export async function GET(
  request: Request,
  { params }: RouteContext<"/api/v1/public/i/[token]">,
) {
  const requestId = createRequestId();
  try {
    await enforceRateLimit(
      `public:ip:${clientIp(request.headers)}`,
      PUBLIC_RATE_LIMIT,
    );
    const { token } = await params;
    const session = await readSession();
    const invitation = await openInvitation(token, {
      weddingId: session?.context.weddingId ?? null,
    });
    if (!invitation) {
      throw new AppError("NOT_FOUND", 404, "This invitation link isn't valid.");
    }
    return ok(invitation, { requestId, headers });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
