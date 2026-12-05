// The words of invitations and reminders, by email and on WhatsApp (PRD
// "Sending invitations"; decision 83). Pure, so they're tested directly.
// Private to the invitations module.
import {
  formatDate,
  formatDayHeading,
  formatTimeFrom,
  formatTimeRange,
  kolkataDateOf,
} from "@/lib/format";

export interface MessageWedding {
  brideName: string;
  groomName: string;
  tagline: string;
  /** YYYY-MM-DD. */
  date: string;
  city: string;
}

export interface MessageEvent {
  name: string;
  startAt: string;
  endAt: string;
  venue: { name: string };
}

export type MessageKind = "INVITE" | "REMINDER";

/** One line, for subjects: no line breaks a name could smuggle in. */
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

const couple = (wedding: MessageWedding) =>
  oneLine(`${wedding.brideName} & ${wedding.groomName}`);

function eventLines(events: MessageEvent[]): string[] {
  return events.map(
    (event) =>
      `- ${oneLine(event.name)}: ${formatDayHeading(
        kolkataDateOf(event.startAt),
      )}, ${formatTimeRange(event.startAt, event.endAt)}, ${oneLine(
        event.venue.name,
      )}`,
  );
}

/** The email a household receives, as plain text. */
export function invitationEmail(input: {
  kind: MessageKind;
  household: string;
  wedding: MessageWedding;
  events: MessageEvent[];
  link: string;
}): { subject: string; text: string } {
  const { wedding } = input;
  const when = formatDate(wedding.date, "long");
  const names = couple(wedding);
  if (input.kind === "REMINDER") {
    return {
      subject: `Reminder: ${names}'s wedding, ${when}`,
      text: [
        `Dear ${oneLine(input.household)},`,
        "",
        `A gentle reminder: ${names} would love to know if you can join them on ${when} in ${oneLine(wedding.city)}.`,
        "",
        "Your invitation, with every event and how to get there:",
        input.link,
        "",
        "With love,",
        names,
      ].join("\n"),
    };
  }
  return {
    subject: `You're invited: ${names}'s wedding, ${when}`,
    text: [
      `Dear ${oneLine(input.household)},`,
      "",
      `${names} ${oneLine(wedding.tagline)}.`,
      `${when} · ${oneLine(wedding.city)}`,
      ...(input.events.length > 0
        ? ["", "You're invited to:", ...eventLines(input.events)]
        : []),
      "",
      "Your personal invitation, with times, venues and directions:",
      input.link,
      "",
      "This link is just for your family, so please don't forward it.",
      "",
      "With love,",
      names,
    ].join("\n"),
  };
}

/** The pre-filled WhatsApp message (short: it's a chat). */
export function whatsappText(input: {
  kind: MessageKind;
  household: string;
  wedding: MessageWedding;
  link: string;
}): string {
  const names = couple(input.wedding);
  const when = formatDate(input.wedding.date, "long");
  const greeting = `Dear ${oneLine(input.household)},`;
  if (input.kind === "REMINDER") {
    return [
      greeting,
      `A gentle reminder: ${names} would love to know if you can join them on ${when}.`,
      `Your invitation: ${input.link}`,
    ].join("\n\n");
  }
  return [
    greeting,
    `${names} ${oneLine(input.wedding.tagline)} on ${when} in ${oneLine(input.wedding.city)}.`,
    `Your personal invitation, with all the events and directions: ${input.link}`,
  ].join("\n\n");
}

/**
 * An event's details to share on WhatsApp (PRD "Events share": Admin,
 * Manager): name, day and time, venue and directions. No household link,
 * so it suits a family group chat (decision 84).
 */
export function eventShareText(event: {
  name: string;
  startAt: string;
  endAt: string;
  muhurthamAt: string | null;
  venue: { name: string; address: string; mapUrl: string };
  dressCode: string | null;
}): string {
  return [
    `*${oneLine(event.name)}*`,
    `${formatDayHeading(kolkataDateOf(event.startAt))}, ${formatTimeRange(event.startAt, event.endAt)}`,
    ...(event.muhurthamAt
      ? [`Muhurtham: ${formatTimeFrom(event.startAt, event.muhurthamAt)}`]
      : []),
    `${oneLine(event.venue.name)}, ${oneLine(event.venue.address)}`,
    ...(event.dressCode ? [`Dress code: ${oneLine(event.dressCode)}`] : []),
    `Directions: ${event.venue.mapUrl}`,
  ].join("\n");
}

/**
 * A wa.me link that opens a chat with the household with the message
 * typed in (PRD: "opens WhatsApp with their phone number and a pre-filled
 * message containing their link"). The organiser presses Send.
 */
export function whatsappUrl(phone: string | null, text: string): string {
  // With no number, WhatsApp asks who to send it to.
  const to = phone ? phone.replace(/\D/g, "") : "";
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}
