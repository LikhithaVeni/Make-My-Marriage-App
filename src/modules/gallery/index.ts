// Public entry point of the gallery module: exports its service and types.
export {
  cleanUpUploads,
  completePhotoUploads,
  deletePhoto,
  DOWNLOAD_LINK_SECONDS,
  galleryJobHandlers,
  listPhotos,
  PENDING_MAX_AGE_MS,
  photoAlbums,
  photoDownloadUrl,
  photoEventLinks,
  purgePhoto,
  reservePhotoUploads,
  THUMB_LINK_SECONDS,
  UPLOAD_LINK_SECONDS,
  type AlbumSummary,
  type CompleteResult,
  type PhotoPage,
  type PhotoView,
  type ReservedUpload,
} from "./service";
export { ALBUMS, createPhotoIndexes, type Album } from "./model";
export { galleryPolicy } from "./policy";
export {
  completeUploadsSchema,
  MAX_BATCH,
  MAX_PHOTO_BYTES,
  listPhotosQuerySchema,
  MAX_THUMB_BYTES,
  PHOTO_PAGE_SIZE,
  PHOTO_TYPES,
  reserveUploadsSchema,
} from "./schemas";
export type {
  CompleteUploadsInput,
  ListPhotosQuery,
  ReserveUploadsInput,
} from "./schemas";
