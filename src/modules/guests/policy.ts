// Permission rules for guests (PRD "Roles and permissions", "Managing
// guests"; API Design "Guests"): Admins and Managers add, edit, export and
// assign households to events; only Admins delete, import and regenerate links.
import type { Policy } from "@/platform/rbac";

export const guestsPolicy = {
  "guests.list": ["ADMIN", "MANAGER"],
  "guests.view": ["ADMIN", "MANAGER"],
  "guests.create": ["ADMIN", "MANAGER"],
  "guests.update": ["ADMIN", "MANAGER"],
  "guests.bulkEvents": ["ADMIN", "MANAGER"],
  "guests.stats": ["ADMIN", "MANAGER"],
  "guests.export": ["ADMIN", "MANAGER"],
  "guests.delete": ["ADMIN"],
  "guests.import": ["ADMIN"],
  "guests.regenerateToken": ["ADMIN"],
} as const satisfies Policy;
