import "server-only";

import { redirect } from "next/navigation";

import { readSession } from "@/lib/session";
import { galleryPolicy } from "@/modules/gallery";
import { authorize } from "@/platform/rbac";

type Action = keyof typeof galleryPolicy;

/**
 * The signed-in organiser, allowed to do `action` (PRD "Photo gallery");
 * anyone else goes back to the dashboard. The app layout already checked the
 * session. The photographer's own upload area comes later.
 */
export async function galleryContext(action: Action) {
  const session = await readSession();
  const role = session?.result.role;
  const roles: readonly string[] = galleryPolicy[action];
  if (!session || !role || !roles.includes(role)) redirect("/dashboard");
  return authorize(session.context, galleryPolicy, action);
}

/** Whether this member's role allows `action`, for showing buttons. */
export function can(role: string, action: Action): boolean {
  const roles: readonly string[] = galleryPolicy[action];
  return roles.includes(role);
}
