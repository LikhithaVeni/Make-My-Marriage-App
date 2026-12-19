import { authorizeRequest } from "@/lib/session";
import { galleryPolicy, photoAlbums } from "@/modules/gallery";
import { errorResponse, ok } from "@/platform/http";
import { createRequestId } from "@/platform/request-id";

const headers = { "Cache-Control": "no-store" };

/**
 * GET /api/v1/photos/albums: per event, guest and professional photo counts
 * and a cover thumbnail (Admin, Manager).
 */
export async function GET() {
  const requestId = createRequestId();
  try {
    const { ctx } = await authorizeRequest(galleryPolicy, "gallery.albums");
    return ok(await photoAlbums(ctx), { requestId, headers });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
