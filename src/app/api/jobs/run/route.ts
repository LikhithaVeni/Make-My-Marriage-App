import { timingSafeEqual } from "node:crypto";

import {
  notificationJobHandlers,
  notifyJobFailed,
} from "@/modules/notifications";
import { galleryJobHandlers } from "@/modules/gallery";
import { invitationJobHandlers } from "@/modules/invitations";
import { adminIdsOf } from "@/modules/wedding";
import { getServerEnv, isConfigured } from "@/platform/env";
import { AppError } from "@/platform/errors";
import { errorResponse, ok } from "@/platform/http";
import { runJobs } from "@/platform/jobs";
import { createRequestId } from "@/platform/request-id";

const headers = { "Cache-Control": "no-store" };

// A run may take up to about 40 seconds (System Design "Runner rules").
export const maxDuration = 60;

function secretMatches(given: string | null, expected: string): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * POST /api/jobs/run: the job runner a scheduler calls every 5 minutes with
 * `X-Job-Secret` (System Design; decision 78). A missing or wrong secret, or
 * no JOB_SECRET set, answers 404 so the endpoint doesn't advertise itself
 * (API Design). Returns `{ data: { processed, failed, remaining } }`
 * (decision 35).
 */
export async function POST(request: Request) {
  const requestId = createRequestId();
  try {
    const env = getServerEnv();
    if (
      !isConfigured("jobs", env) ||
      !secretMatches(request.headers.get("X-Job-Secret"), env.JOB_SECRET!)
    ) {
      throw new AppError("NOT_FOUND", 404, "Not found.");
    }
    const result = await runJobs({
      handlers: {
        ...notificationJobHandlers,
        ...invitationJobHandlers,
        ...galleryJobHandlers,
      },
      // A job that failed for good is shown to the wedding's Admins.
      onFailed: async (job) => {
        if (!job.weddingId) return;
        const weddingId = job.weddingId.toString();
        await notifyJobFailed({
          weddingId,
          adminIds: await adminIdsOf(weddingId),
          job: {
            type: job.type,
            payload: job.payload,
            lastError: job.lastError,
          },
        });
      },
    });
    return ok(result, { requestId, headers });
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}

/**
 * Every other method answers 404 too, rather than Next.js's automatic 405,
 * which would show that the address exists (API Design).
 */
function hidden(): Response {
  return errorResponse(new AppError("NOT_FOUND", 404, "Not found."), {
    requestId: createRequestId(),
    headers,
  });
}

export const GET = hidden;
export const PUT = hidden;
export const PATCH = hidden;
export const DELETE = hidden;
