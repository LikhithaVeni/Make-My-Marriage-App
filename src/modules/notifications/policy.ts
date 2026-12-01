// Permission rules for notifications (API Design: "All organisers").
import type { Policy } from "@/platform/rbac";

export const notificationsPolicy = {
  "notifications.list": ["ADMIN", "MANAGER", "PHOTOGRAPHER"],
  "notifications.read": ["ADMIN", "MANAGER", "PHOTOGRAPHER"],
} as const satisfies Policy;
