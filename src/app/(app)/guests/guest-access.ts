import "server-only";

import { notFound, redirect } from "next/navigation";

import { readSession } from "@/lib/session";
import { getGuest, guestsPolicy } from "@/modules/guests";
import { AppError } from "@/platform/errors";
import { authorize } from "@/platform/rbac";

/**
 * The signed-in Admin or Manager allowed this action (API Design "Guests");
 * anyone else goes back to the dashboard. The app layout already checked
 * the session.
 */
export async function guestsContext(action: keyof typeof guestsPolicy) {
  const session = await readSession();
  const role = session?.result.role;
  const roles: readonly string[] = guestsPolicy[action];
  if (!session || !role || !roles.includes(role)) redirect("/dashboard");
  return authorize(session.context, guestsPolicy, action);
}

/** The household, or the 404 page when it isn't in this wedding. */
export async function guestOr404(
  ctx: Awaited<ReturnType<typeof guestsContext>>,
  id: string,
) {
  try {
    return await getGuest(ctx, id);
  } catch (err) {
    if (err instanceof AppError && err.code === "NOT_FOUND") notFound();
    throw err;
  }
}
