import { authorizeRequest } from "@/lib/session";
import {
  galleryPolicy,
  listPhotos,
  listPhotosQuerySchema,
} from "@/modules/gallery";
import { AppError } from "@/platform/errors";
import { errorResponse, list } from "@/platform/http";
import { createRequestId } from "@/platform/request-id";

const headers = { "Cache-Control": "no-store" };

/**
 * GET /api/v1/photos: ready photos, newest first, with signed thumbnail
 * links (Admin, Manager; Photographer for professional albums only).
 */
export async function GET(request: Request) {
  const requestId = createRequestId();
  try {
    const { ctx } = await authorizeRequest(galleryPolicy, "gallery.view");
    const parsed = listPhotosQuerySchema.safeParse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    if (!parsed.success) {
      throw new AppError("VALIDATION_FAILED", 400, "Some filters are invalid.");
    }
    const page = await listPhotos(ctx, parsed.data);
    return list(
      page.photos,
      { nextCursor: page.nextCursor, limit: page.limit },
      { requestId, headers },
    );
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
