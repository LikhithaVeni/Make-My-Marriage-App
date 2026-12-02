// How a guest household's side and invitation status read, shared by the
// guests pages, the API's activity sentences and exports.

export type GuestSide = "BRIDE" | "GROOM";
export type GuestInviteStatus = "NOT_SENT" | "SENT" | "OPENED";
export type GuestRsvpStatus = "PENDING" | "ATTENDING" | "NOT_ATTENDING";

export const SIDE_LABELS: Record<GuestSide, string> = {
  BRIDE: "Bride's side",
  GROOM: "Groom's side",
};

/** PRD: Not sent → Sent → Link opened. */
export const INVITE_STATUS_LABELS: Record<GuestInviteStatus, string> = {
  NOT_SENT: "Not sent",
  SENT: "Sent",
  OPENED: "Link opened",
};

export const RSVP_LABELS: Record<GuestRsvpStatus, string> = {
  PENDING: "Pending",
  ATTENDING: "Attending",
  NOT_ATTENDING: "Not attending",
};
