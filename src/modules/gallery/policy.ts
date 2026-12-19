// Permission rules for the gallery (API Design "Gallery and upload
// endpoints"; System Design `gallery.uploadPro: [ADMIN, PHOTOGRAPHER]`).
import type { Policy } from "@/platform/rbac";

export const galleryPolicy = {
  /** Reaching the upload endpoints at all; the album decides the rest. */
  "gallery.upload": ["ADMIN", "MANAGER", "PHOTOGRAPHER"],
  "gallery.uploadGuest": ["ADMIN", "MANAGER"],
  "gallery.uploadPro": ["ADMIN", "PHOTOGRAPHER"],
  /** Photographers see only the professional albums. */
  "gallery.view": ["ADMIN", "MANAGER", "PHOTOGRAPHER"],
  "gallery.albums": ["ADMIN", "MANAGER"],
  "gallery.download": ["ADMIN", "MANAGER"],
  /** Admins delete any photo; Photographers only their own PRO photos. */
  "gallery.delete": ["ADMIN", "PHOTOGRAPHER"],
} as const satisfies Policy;
