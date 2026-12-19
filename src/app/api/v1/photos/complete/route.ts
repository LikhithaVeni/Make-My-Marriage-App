import { authorizeRequest } from "@/lib/session";
import {
  completePhotoUploads,
  completeUploadsSchema,
  galleryPolicy,
} from "@/modules/gallery";
import { errorResponse, ok } from "@/platform/http";
import { parseJsonBody, requireCsrfHeader } from "@/platform/request";
import { createRequestId } from "@/platform/request-id";

const headers = { "Cache-Control": "no-store" };

/** POST /api/v1/photos/complete: confirm up to 20 uploaded photos. */
export async function POST(request: Request) {
  const requestId = createRequestId();
  try {
    requireCsrfHeader(request);
    const { ctx } = await authorizeRequest(galleryPolicy, "gallery.upload");
    const input = await parseJsonBody(request, completeUploadsSchema);
    return ok(await completePhotoUploads(ctx, input), { requestId, headers });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
