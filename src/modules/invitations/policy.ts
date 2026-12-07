// Permission rules for invitations (PRD "Sending invitations"; API Design
// "Invitations" and "Authorization summary"): Admins and Managers send to
// one household by email or WhatsApp and remind; only Admins bulk-send and
// see the email queue.
import type { Policy } from "@/platform/rbac";

export const invitationsPolicy = {
  "invitations.send": ["ADMIN", "MANAGER"],
  "invitations.bulk": ["ADMIN"],
  "invitations.queue": ["ADMIN"],
  /** Per-event headcount for caterers (API Design "Headcount export"). */
  "invitations.headcount": ["ADMIN", "MANAGER"],
} as const satisfies Policy;
