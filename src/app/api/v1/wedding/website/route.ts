import { authorizeRequest } from "@/lib/session";
import {
  updateWebsite,
  updateWebsiteSchema,
  weddingPolicy,
} from "@/modules/wedding";
import { errorResponse, ok } from "@/platform/http";
import { parseJsonBody, requireCsrfHeader } from "@/platform/request";
import { createRequestId } from "@/platform/request-id";

const headers = { "Cache-Control": "no-store" };

/**
 * PATCH /api/v1/wedding/website (Admin): `{ published?, showEventsPublicly? }`
 * (API Design "Wedding, website and member endpoints"; decision 85).
 */
export async function PATCH(request: Request) {
  const requestId = createRequestId();
  try {
    requireCsrfHeader(request);
    const { ctx } = await authorizeRequest(weddingPolicy, "website.update");
    const input = await parseJsonBody(request, updateWebsiteSchema);
    return ok(
      { wedding: await updateWebsite(ctx, input) },
      { requestId, headers },
    );
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
