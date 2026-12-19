import { z } from "zod";

import { authorizeRequest } from "@/lib/session";
import { eventsPolicy, reserveEventCover } from "@/modules/events";
import { errorResponse, ok } from "@/platform/http";
import { parseJsonBody, requireCsrfHeader } from "@/platform/request";
import { createRequestId } from "@/platform/request-id";

const headers = { "Cache-Control": "no-store" };

const reserveSchema = z.object({ bytes: z.number().int().min(1) });

/**
 * POST /api/v1/events/{id}/cover/uploads: a signed link to upload a new
 * cover photo to, valid 10 minutes (Admin, Manager; decision 94).
 */
export async function POST(
  request: Request,
  { params }: RouteContext<"/api/v1/events/[id]/cover/uploads">,
) {
  const requestId = createRequestId();
  try {
    requireCsrfHeader(request);
    const { ctx } = await authorizeRequest(eventsPolicy, "events.update");
    const input = await parseJsonBody(request, reserveSchema);
    return ok(await reserveEventCover(ctx, (await params).id, input), {
      requestId,
      headers,
    });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
