// Public entry point of the gallery module: exports its service and types.
export {
  cleanUpUploads,
  completePhotoUploads,
  completeQrUploads,
  deletePhoto,
  DOWNLOAD_LINK_SECONDS,
  galleryJobHandlers,
  listPhotos,
  PENDING_MAX_AGE_MS,
  photoAlbums,
  photoDownloadUrl,
  photoEventLinks,
  purgePhoto,
  QR_PHOTOS_PER_HOUR,
  QR_UPLOADER_NAME,
  qrUploadPage,
  reservePhotoUploads,
  reserveQrUploads,
  THUMB_LINK_SECONDS,
  UPLOAD_LINK_SECONDS,
  type AlbumSummary,
  type CompleteResult,
  type PhotoPage,
  type PhotoView,
  type QrUploadPage,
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
  reserveQrUploadsSchema,
  reserveUploadsSchema,
} from "./schemas";
export type {
  CompleteUploadsInput,
  ListPhotosQuery,
  ReserveQrUploadsInput,
  ReserveUploadsInput,
} from "./schemas";
