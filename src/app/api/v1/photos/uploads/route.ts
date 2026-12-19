import { authorizeRequest } from "@/lib/session";
import {
  galleryPolicy,
  reservePhotoUploads,
  reserveUploadsSchema,
} from "@/modules/gallery";
import { errorResponse, ok } from "@/platform/http";
import { parseJsonBody, requireCsrfHeader } from "@/platform/request";
import { createRequestId } from "@/platform/request-id";

const headers = { "Cache-Control": "no-store" };

/**
 * POST /api/v1/photos/uploads: reserve up to 20 uploads and get signed PUT
 * links (guest album: Admin, Manager; professional album: Admin,
 * Photographer).
 */
export async function POST(request: Request) {
  const requestId = createRequestId();
  try {
    requireCsrfHeader(request);
    const { ctx } = await authorizeRequest(galleryPolicy, "gallery.upload");
    const input = await parseJsonBody(request, reserveUploadsSchema);
    return ok(await reservePhotoUploads(ctx, input), { requestId, headers });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
