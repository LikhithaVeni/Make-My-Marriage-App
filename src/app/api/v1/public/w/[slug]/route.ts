import { readSession } from "@/lib/session";
import { publicWebsite } from "@/modules/invitations";
import { AppError } from "@/platform/errors";
import { errorResponse, ok } from "@/platform/http";
import {
  clientIp,
  enforceRateLimit,
  PUBLIC_RATE_LIMIT,
} from "@/platform/rate-limit";
import { createRequestId } from "@/platform/request-id";

const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

/**
 * GET /api/v1/public/w/{slug}: the public wedding website, with no login
 * (API Design "Public endpoints"). Unpublished: `{ published: false,
 * title }`. An address no wedding has is 404 NOT_FOUND.
 */
export async function GET(
  request: Request,
  { params }: RouteContext<"/api/v1/public/w/[slug]">,
) {
  const requestId = createRequestId();
  try {
    await enforceRateLimit(
      `public:ip:${clientIp(request.headers)}`,
      PUBLIC_RATE_LIMIT,
    );
    const { slug } = await params;
    const session = await readSession();
    const website = await publicWebsite(slug, {
      weddingId: session?.context.weddingId ?? null,
    });
    if (!website) {
      throw new AppError(
        "NOT_FOUND",
        404,
        "There's no wedding at this address.",
      );
    }
    return ok(website, { requestId, headers });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
