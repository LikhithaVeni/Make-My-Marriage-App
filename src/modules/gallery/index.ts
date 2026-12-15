// Public entry point of the gallery module: exports its service and types.
export {
  cleanUpUploads,
  completePhotoUploads,
  deletePhoto,
  DOWNLOAD_LINK_SECONDS,
  galleryJobHandlers,
  PENDING_MAX_AGE_MS,
  photoDownloadUrl,
  photoEventLinks,
  purgePhoto,
  reservePhotoUploads,
  UPLOAD_LINK_SECONDS,
  type CompleteResult,
  type ReservedUpload,
} from "./service";
export { ALBUMS, createPhotoIndexes, type Album } from "./model";
export { galleryPolicy } from "./policy";
export {
  completeUploadsSchema,
  MAX_BATCH,
  MAX_PHOTO_BYTES,
  MAX_THUMB_BYTES,
  PHOTO_TYPES,
  reserveUploadsSchema,
} from "./schemas";
export type { CompleteUploadsInput, ReserveUploadsInput } from "./schemas";
