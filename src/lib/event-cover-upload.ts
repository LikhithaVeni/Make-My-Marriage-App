import { deleteJson, postJson, putJson } from "@/lib/api-client";
import { preparePhoto, UnreadablePhotoError } from "@/lib/photo-resize";

/** A problem with the photo or the upload itself, worded for the person. */
export class CoverUploadError extends Error {}

/**
 * Makes `file` the event's cover (decision 94): shrinks it on the phone,
 * reserves a signed link, sends the file straight to storage, then saves it
 * as the cover. Throws CoverUploadError, or the API's ApiError.
 */
export async function uploadEventCover(
  eventId: string,
  file: File,
): Promise<void> {
  let full: Blob;
  try {
    full = (await preparePhoto(file)).full;
  } catch (error) {
    if (error instanceof UnreadablePhotoError) {
      throw new CoverUploadError(
        "That isn't a photo this browser can read. iPhone HEIC photos: choose “Most Compatible” in Camera settings, or share as JPEG.",
      );
    }
    throw error;
  }
  const reserved = await postJson<{
    key: string;
    putUrl: string;
    headers: { "Content-Type": string };
  }>(`/api/v1/events/${eventId}/cover/uploads`, { bytes: full.size });
  const sent = await fetch(reserved.putUrl, {
    method: "PUT",
    headers: reserved.headers,
    body: full,
  }).catch(() => null);
  if (!sent?.ok) {
    throw new CoverUploadError(
      "The cover photo didn't upload. Check your connection and try again.",
    );
  }
  await putJson(`/api/v1/events/${eventId}/cover`, { key: reserved.key });
}

/** Back to the default floral frame. */
export function resetEventCover(eventId: string): Promise<void> {
  return deleteJson(`/api/v1/events/${eventId}/cover`);
}
