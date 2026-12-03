import { eventChoices } from "@/lib/event-choices";
import { authorizeRequest } from "@/lib/session";
import {
  guestsPolicy,
  MAX_IMPORT_BYTES,
  previewImport,
} from "@/modules/guests";
import { AppError } from "@/platform/errors";
import { errorResponse, ok } from "@/platform/http";
import { requireCsrfHeader } from "@/platform/request";
import { createRequestId } from "@/platform/request-id";

const headers = { "Cache-Control": "no-store" };

/** Room for the multipart wrapping around a 2 MB file. */
const MAX_BODY_BYTES = MAX_IMPORT_BYTES + 64 * 1024;

const tooLarge = () =>
  new AppError("FILE_TOO_LARGE", 413, "Choose a file of up to 2 MB.");

/**
 * POST /api/v1/guests/import/preview (Admin): `multipart/form-data` with
 * `file`, an .xlsx or .csv up to 2 MB. Returns each row as valid, error or
 * duplicate; nothing is saved and the file isn't kept (API Design "Import").
 */
export async function POST(request: Request) {
  const requestId = createRequestId();
  try {
    requireCsrfHeader(request);
    const { ctx } = await authorizeRequest(guestsPolicy, "guests.import");
    const length = Number(request.headers.get("Content-Length") ?? 0);
    if (length > MAX_BODY_BYTES) throw tooLarge();

    let file: FormDataEntryValue | null;
    try {
      file = (await request.formData()).get("file");
    } catch {
      file = null;
    }
    if (!(file instanceof File) || file.size === 0) {
      throw new AppError("VALIDATION_FAILED", 400, "Choose a file.", {
        fields: { file: "Choose an Excel or CSV file" },
      });
    }
    if (file.size > MAX_IMPORT_BYTES) throw tooLarge();

    const { events, onWeddingDay } = await eventChoices(ctx);
    const preview = await previewImport(
      ctx,
      { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) },
      {
        events: events.map(({ id, name }) => ({ id, name })),
        defaultEventIds: onWeddingDay,
      },
    );
    return ok(preview, { requestId, headers });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
