import { authorizeRequest } from "@/lib/session";
import { galleryPolicy, photoDownloadUrl } from "@/modules/gallery";
import { errorResponse, ok } from "@/platform/http";
import { createRequestId } from "@/platform/request-id";

const headers = { "Cache-Control": "no-store" };

/**
 * GET /api/v1/photos/{id}/download: a signed link to the full-size photo,
 * valid 1 hour (Admin, Manager).
 */
export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/v1/photos/[id]/download">,
) {
  const requestId = createRequestId();
  try {
    const { ctx } = await authorizeRequest(galleryPolicy, "gallery.download");
    return ok(await photoDownloadUrl(ctx, (await params).id), {
      requestId,
      headers,
    });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
