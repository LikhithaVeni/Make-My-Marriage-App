// Public entry point of the notifications module: exports its service and types.
export {
  listNotifications,
  markNotificationsRead,
  notificationJobHandlers,
  notifyJobFailed,
  notifyMemberJoined,
  notifyRsvp,
  notifyTaskAssigned,
  sendEmailJob,
  type EmailPayload,
  type NotificationPage,
  type NotificationView,
} from "./service";
export {
  createNotificationIndexes,
  NOTIFICATION_TYPES,
  type NotificationType,
} from "./model";
export { notificationsPolicy } from "./policy";
export { listNotificationsQuerySchema, markReadSchema } from "./schemas";
export type { ListNotificationsQuery, MarkReadInput } from "./schemas";
