import { authorizeRequest } from "@/lib/session";
import { eventNamesOf } from "@/modules/events";
import {
  commitImport,
  guestsPolicy,
  importCommitSchema,
} from "@/modules/guests";
import { errorResponse, ok } from "@/platform/http";
import { parseJsonBody, requireCsrfHeader } from "@/platform/request";
import { createRequestId } from "@/platform/request-id";

const headers = { "Cache-Control": "no-store" };

/**
 * POST /api/v1/guests/import/commit (Admin): `{ rows, onDuplicate }` from
 * the preview. Re-checks every row and returns `{ created, updated,
 * skipped }` (API Design "Import").
 */
export async function POST(request: Request) {
  const requestId = createRequestId();
  try {
    requireCsrfHeader(request);
    const { ctx } = await authorizeRequest(guestsPolicy, "guests.import");
    const input = await parseJsonBody(request, importCommitSchema);
    const result = await commitImport(ctx, input, await eventNamesOf(ctx));
    return ok(result, { requestId, headers });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
