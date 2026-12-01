import { authorizeRequest } from "@/lib/session";
import {
  listNotifications,
  listNotificationsQuerySchema,
  notificationsPolicy,
} from "@/modules/notifications";
import { AppError } from "@/platform/errors";
import { errorResponse } from "@/platform/http";
import { createRequestId, REQUEST_ID_HEADER } from "@/platform/request-id";
import { NextResponse } from "next/server";

const headers = { "Cache-Control": "no-store" };

/**
 * GET /api/v1/notifications?limit=20: the bell's list, newest first, with
 * `unreadCount` beside `data` and `page` (API Design).
 */
export async function GET(request: Request) {
  const requestId = createRequestId();
  try {
    const { ctx } = await authorizeRequest(
      notificationsPolicy,
      "notifications.list",
    );
    const parsed = listNotificationsQuerySchema.safeParse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    if (!parsed.success) {
      throw new AppError(
        "VALIDATION_FAILED",
        400,
        "Some filters are invalid.",
        {
          fields: { query: parsed.error.issues[0]?.message ?? "Invalid" },
        },
      );
    }
    const page = await listNotifications(ctx, parsed.data);
    return NextResponse.json(
      {
        data: page.notifications,
        unreadCount: page.unreadCount,
        page: { nextCursor: page.nextCursor, limit: page.limit },
      },
      {
        headers: {
          ...headers,
          "Content-Type": "application/json; charset=utf-8",
          [REQUEST_ID_HEADER]: requestId,
        },
      },
    );
  } catch (err) {
    return errorResponse(err, { requestId, headers });
  }
}
