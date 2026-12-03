import { kolkataDateOf } from "@/lib/format";
import { authorizeRequest } from "@/lib/session";
import { exportGuests, guestsPolicy, parseExportQuery } from "@/modules/guests";
import { AppError } from "@/platform/errors";
import { errorResponse } from "@/platform/http";
import { createRequestId, REQUEST_ID_HEADER } from "@/platform/request-id";

const XLSX_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/**
 * GET /api/v1/guests/export?format=xlsx (Admin, Manager): the guest list
 * as Excel with the list's filters applied (API Design; PRD "Exports").
 */
export async function GET(request: Request) {
  const requestId = createRequestId();
  const headers = { "Cache-Control": "no-store" };
  try {
    const { ctx } = await authorizeRequest(guestsPolicy, "guests.export");
    const parsed = parseExportQuery(new URL(request.url).searchParams);
    if (!parsed.success) {
      throw new AppError(
        "VALIDATION_FAILED",
        400,
        "Some filters are invalid.",
        {
          fields: { [parsed.field]: "Not a valid value" },
        },
      );
    }
    const file = await exportGuests(ctx, parsed.data);
    const name = `guests-${kolkataDateOf(new Date())}.xlsx`;
    return new Response(file as BodyInit, {
      status: 200,
      headers: {
        ...headers,
        "Content-Type": XLSX_TYPE,
        "Content-Disposition": `attachment; filename="${name}"`,
        [REQUEST_ID_HEADER]: requestId,
      },
    });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
