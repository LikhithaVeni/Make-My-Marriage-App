import { authorizeRequest } from "@/lib/session";
import { deletePhoto, galleryPolicy } from "@/modules/gallery";
import { errorResponse, noContent } from "@/platform/http";
import { requireCsrfHeader } from "@/platform/request";
import { createRequestId } from "@/platform/request-id";

const headers = { "Cache-Control": "no-store" };

/**
 * DELETE /api/v1/photos/{id}: hide a photo now and remove its files later
 * (Admin; Photographer for their own professional photos), 204.
 */
export async function DELETE(
  request: Request,
  { params }: RouteContext<"/api/v1/photos/[id]">,
) {
  const requestId = createRequestId();
  try {
    requireCsrfHeader(request);
    const { ctx } = await authorizeRequest(galleryPolicy, "gallery.delete");
    await deletePhoto(ctx, (await params).id);
    return noContent({ requestId, headers });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
