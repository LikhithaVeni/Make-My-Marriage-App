import "server-only";

import type { EventChoice } from "@/components/guests/GuestForm";
import { dateParts, kolkataDateOf } from "@/lib/format";
import { listEvents } from "@/modules/events";
import { getWedding } from "@/modules/wedding";
import type { WeddingContext } from "@/platform/rbac";

/**
 * The wedding's events for the household form, in date order, and the ones
 * on the wedding date, which a new household starts invited to (PRD "Main
 * wedding event selected by default"; decision 80).
 */
export async function eventChoices(ctx: WeddingContext): Promise<{
  events: EventChoice[];
  onWeddingDay: string[];
}> {
  const [events, wedding] = await Promise.all([
    listEvents(ctx),
    getWedding(ctx),
  ]);
  return {
    events: events.map((event) => {
      const { weekday, day, month } = dateParts(kolkataDateOf(event.startAt));
      return {
        id: event.id,
        name: event.name,
        when: `${weekday} ${day} ${month}`,
      };
    }),
    onWeddingDay: events
      .filter((event) => kolkataDateOf(event.startAt) === wedding.date)
      .map((event) => event.id),
  };
}
