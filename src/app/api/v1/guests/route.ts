import { authorizeRequest } from "@/lib/session";
import {
  createGuest,
  createGuestSchema,
  guestsPolicy,
  listGuests,
  parseGuestQuery,
} from "@/modules/guests";
import { AppError } from "@/platform/errors";
import { errorResponse, list, ok } from "@/platform/http";
import { parseJsonBody, requireCsrfHeader } from "@/platform/request";
import { createRequestId } from "@/platform/request-id";

const headers = { "Cache-Control": "no-store" };

/** GET /api/v1/guests: search, filter and page households (Admin, Manager). */
export async function GET(request: Request) {
  const requestId = createRequestId();
  try {
    const { ctx } = await authorizeRequest(guestsPolicy, "guests.list");
    const parsed = parseGuestQuery(new URL(request.url).searchParams);
    if (!parsed.success) {
      const fields: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        fields[String(issue.path[0] ?? "query")] ??= issue.message;
      }
      throw new AppError(
        "VALIDATION_FAILED",
        400,
        "Some filters are invalid.",
        { fields },
      );
    }
    const page = await listGuests(ctx, parsed.data);
    return list(
      page.guests,
      { nextCursor: page.nextCursor, limit: page.limit },
      { requestId, headers },
    );
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}

/** POST /api/v1/guests: add a household (Admin, Manager), 201; 409 PHONE_EXISTS. */
export async function POST(request: Request) {
  const requestId = createRequestId();
  try {
    requireCsrfHeader(request);
    const { ctx } = await authorizeRequest(guestsPolicy, "guests.create");
    const input = await parseJsonBody(request, createGuestSchema);
    return ok(await createGuest(ctx, input), {
      requestId,
      headers,
      status: 201,
    });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
