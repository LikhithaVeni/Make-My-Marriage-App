import { authorizeRequest } from "@/lib/session";
import { eventsPolicy, uploadQrCode } from "@/modules/events";
import { AppError } from "@/platform/errors";
import { errorResponse } from "@/platform/http";
import { createRequestId, REQUEST_ID_HEADER } from "@/platform/request-id";

const CONTENT_TYPES = { svg: "image/svg+xml", png: "image/png" };

/** "Pelli Lunch!" → "pelli-lunch", for the file name. */
function slugOf(name: string): string {
  return (
    name
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "event"
  );
}

/**
 * GET /api/v1/events/{id}/qr?format=svg|png (Admin): the event's photo
 * upload QR code for printing (API Design "Events"; System Design "QR
 * codes"). `download=1` saves it as a file instead of showing it.
 */
export async function GET(
  request: Request,
  { params }: RouteContext<"/api/v1/events/[id]/qr">,
) {
  const requestId = createRequestId();
  const headers = { "Cache-Control": "no-store" };
  try {
    const { ctx } = await authorizeRequest(eventsPolicy, "events.uploadQr");
    const query = new URL(request.url).searchParams;
    const format = query.get("format") ?? "svg";
    if (format !== "svg" && format !== "png") {
      throw new AppError("VALIDATION_FAILED", 400, "Choose svg or png.", {
        fields: { format: "Not a valid value" },
      });
    }
    const { eventName, body } = await uploadQrCode(
      ctx,
      (await params).id,
      format,
    );
    const name = `photo-upload-qr-${slugOf(eventName)}.${format}`;
    return new Response(body as BodyInit, {
      status: 200,
      headers: {
        ...headers,
        "Content-Type": CONTENT_TYPES[format],
        "Content-Disposition": `${query.get("download") === "1" ? "attachment" : "inline"}; filename="${name}"`,
        "X-Content-Type-Options": "nosniff",
        [REQUEST_ID_HEADER]: requestId,
      },
    });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
