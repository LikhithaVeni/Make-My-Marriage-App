import { authorizeRequest } from "@/lib/session";
import {
  eventHeadcount,
  headcountFileName,
  headcountPdf,
  headcountQuerySchema,
  headcountXlsx,
  invitationsPolicy,
} from "@/modules/invitations";
import { AppError } from "@/platform/errors";
import { errorResponse, ok } from "@/platform/http";
import { createRequestId, REQUEST_ID_HEADER } from "@/platform/request-id";

const CONTENT_TYPES = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
};

/**
 * GET /api/v1/events/{id}/headcount?format=json|xlsx|pdf (Admin, Manager):
 * attending households, names and counts for one event (API Design; PRD
 * "Per-event headcount"; decision 88).
 */
export async function GET(
  request: Request,
  { params }: RouteContext<"/api/v1/events/[id]/headcount">,
) {
  const requestId = createRequestId();
  const headers = { "Cache-Control": "no-store" };
  try {
    const { ctx } = await authorizeRequest(
      invitationsPolicy,
      "invitations.headcount",
    );
    const parsed = headcountQuerySchema.safeParse({
      format: new URL(request.url).searchParams.get("format") ?? undefined,
    });
    if (!parsed.success) {
      throw new AppError(
        "VALIDATION_FAILED",
        400,
        "Choose json, xlsx or pdf.",
        {
          fields: { format: "Not a valid value" },
        },
      );
    }
    const { format } = parsed.data;
    const view = await eventHeadcount(ctx, (await params).id);
    if (format === "json") return ok(view, { requestId, headers });

    const file =
      format === "xlsx" ? await headcountXlsx(view) : await headcountPdf(view);
    return new Response(file as BodyInit, {
      status: 200,
      headers: {
        ...headers,
        "Content-Type": CONTENT_TYPES[format],
        "Content-Disposition": `attachment; filename="${headcountFileName(view, format)}"`,
        [REQUEST_ID_HEADER]: requestId,
      },
    });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
