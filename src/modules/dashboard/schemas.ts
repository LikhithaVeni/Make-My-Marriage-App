import { z } from "zod";

// Response of GET /api/v1/dashboard: the shape in docs/API Design v1.md
// ("Dashboard"), extended as listed in docs/decisions.md (decision 40).
// `null` means the feature behind a part isn't built yet, so its card says
// what it comes with instead of showing a misleading zero (decision 73).

const id = z.string().min(1);
// Calendar date, e.g. "2028-01-28".
const date = z.iso.date();
// Instant with its offset, e.g. "2028-01-26T10:00:00+05:30".
const dateTime = z.iso.datetime({ offset: true });
const count = z.number().int().nonnegative();
// Money is integer paise (docs/Database Design v1.md).
const paise = z.number().int().nonnegative();

/** At most this many tasks come back in myTasks (API Design: "up to 10"). */
export const MY_TASKS_LIMIT = 10;

export const taskPrioritySchema = z.enum(["LOW", "MEDIUM", "HIGH"]);

export const dashboardSchema = z.object({
  // The date in Asia/Kolkata that daysLeft, overdue flags and due labels are
  // all measured from, so the cards never disagree about "today".
  today: date,
  countdown: z.object({
    date,
    daysLeft: z.number().int(),
    title: z.string().min(1),
    city: z.string().min(1),
    coverUrl: z.url().nullable(),
  }),
  // Up to 10 tasks assigned to the viewer, overdue first.
  myTasks: z
    .array(
      z.object({
        id,
        title: z.string().min(1),
        dueDate: date.nullable(),
        overdue: z.boolean(),
        priority: taskPrioritySchema,
        eventName: z.string().nullable(),
      }),
    )
    .max(MY_TASKS_LIMIT),
  // The viewer's open tasks by My tasks tab (decision 79): all, overdue, and
  // due in the next 7 days without being overdue. Not capped like myTasks.
  myTaskCounts: z.object({
    open: count,
    overdue: count,
    dueThisWeek: count,
  }),
  // Overdue tasks are also counted in todo or inProgress.
  tasks: z.object({
    todo: count,
    inProgress: count,
    completed: count,
    overdue: count,
  }),
  upcomingEvents: z
    .array(
      z.object({
        id,
        name: z.string().min(1),
        startAt: dateTime,
        endAt: dateTime,
        venueName: z.string().min(1),
        dressCode: z.string().nullable(),
        // Under way right now: started and not yet ended (decision 79).
        live: z.boolean(),
      }),
    )
    .max(3),
  totals: z.object({
    // Organisers in the wedding, including the viewer.
    members: count,
    events: count,
    // Vendors, then Guests (Phase 2).
    vendors: count.nullable(),
    // Booked (booked, advance paid, fully paid) and still enquiring
    // (enquired, quoted); cancelled vendors count only in `vendors`.
    vendorsBooked: count.nullable(),
    vendorsEnquiring: count.nullable(),
    households: count.nullable(),
    people: count.nullable(),
  }),
  // The wedding website (decision 86): published or not, and its link.
  website: z.object({
    published: z.boolean(),
    url: z.string().url(),
  }),
  // Invitations (decision 84): households by invitation status.
  invitations: z
    .object({
      notSent: count,
      sent: count,
      opened: count,
      noEmail: count,
    })
    .nullable(),
  // RSVP (Phase 2).
  rsvp: z
    .object({
      replied: count,
      pending: count,
      byEvent: z.array(
        z.object({
          eventId: id,
          name: z.string().min(1),
          attendingPeople: count,
        }),
      ),
    })
    .nullable(),
  // Expenses.
  money: z
    .object({
      spentPaise: paise,
      pendingPaise: paise,
      nextDue: z
        .object({ description: z.string().min(1), dueDate: date })
        .nullable(),
      // Nearest due first.
      pendingPayments: z
        .array(
          z.object({
            id,
            description: z.string().min(1),
            vendorName: z.string().nullable(),
            amountPaise: paise,
            dueDate: date,
          }),
        )
        .max(3),
    })
    .nullable(),
  // Vendors.
  weddingDayContacts: z
    .array(
      z.object({
        id,
        name: z.string().min(1),
        role: z.string().min(1),
        // E.164, e.g. "+919876543210".
        phone: z.string().regex(/^\+[1-9]\d{6,14}$/),
      }),
    )
    .max(4)
    .nullable(),
  // Activity log.
  recentActivity: z
    .array(
      z.object({
        id,
        summary: z.string().min(1),
        actorName: z.string().min(1),
        at: dateTime,
      }),
    )
    .max(10)
    .nullable(),
  // Admins only.
  storage: z.object({ usedBytes: count }).optional(),
});

export type Dashboard = z.infer<typeof dashboardSchema>;
export type TaskPriority = z.infer<typeof taskPrioritySchema>;
