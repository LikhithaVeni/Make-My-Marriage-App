import { z } from "zod";

import { authorizeRequest } from "@/lib/session";
import {
  eventsPolicy,
  removeEventCover,
  setEventCover,
} from "@/modules/events";
import { errorResponse, noContent } from "@/platform/http";
import { parseJsonBody, requireCsrfHeader } from "@/platform/request";
import { createRequestId } from "@/platform/request-id";

const headers = { "Cache-Control": "no-store" };

const setSchema = z.object({ key: z.string().min(1).max(300) });

/**
 * PUT /api/v1/events/{id}/cover: make the uploaded photo the event's cover
 * (Admin, Manager; decision 94), 204.
 */
export async function PUT(
  request: Request,
  { params }: RouteContext<"/api/v1/events/[id]/cover">,
) {
  const requestId = createRequestId();
  try {
    requireCsrfHeader(request);
    const { ctx } = await authorizeRequest(eventsPolicy, "events.update");
    const { key } = await parseJsonBody(request, setSchema);
    await setEventCover(ctx, (await params).id, key);
    return noContent({ requestId, headers });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}

/** DELETE /api/v1/events/{id}/cover: back to the default frame, 204. */
export async function DELETE(
  request: Request,
  { params }: RouteContext<"/api/v1/events/[id]/cover">,
) {
  const requestId = createRequestId();
  try {
    requireCsrfHeader(request);
    const { ctx } = await authorizeRequest(eventsPolicy, "events.update");
    await removeEventCover(ctx, (await params).id);
    return noContent({ requestId, headers });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
