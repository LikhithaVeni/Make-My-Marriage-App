"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { FormAlert } from "@/components/auth/FormAlert";
import { problemMessage } from "@/components/members/problem-message";
import { buttonClass } from "@/components/ui/ButtonLink";
import { SelectField } from "@/components/ui/SelectField";
import { TextAreaField } from "@/components/ui/TextAreaField";
import { TextField } from "@/components/ui/TextField";
import { ApiError, patchJson, postJson } from "@/lib/api-client";
import { SIDE_LABELS } from "@/lib/guest-labels";
import type { GuestView } from "@/modules/guests";

type Field = "name" | "phone" | "email" | "side" | "allowedCount" | "notes";
type Values = Record<Field, string> & { invitedEventIds: string[] };

/** Form order, for focusing the first field with a problem. */
const FIELDS: (Field | "invitedEventIds")[] = [
  "name",
  "phone",
  "email",
  "side",
  "allowedCount",
  "invitedEventIds",
  "notes",
];

/** Database Design: 1–20 people per household. */
const COUNTS = Array.from({ length: 20 }, (_, i) => i + 1);

export interface EventChoice {
  id: string;
  name: string;
  /** "Sun 26 Jan", for telling events apart. */
  when: string;
}

/** "+919876543210" → "98765 43210" for editing; others as stored. */
function phoneForInput(phone: string): string {
  const india = /^\+91(\d{5})(\d{5})$/.exec(phone);
  return india ? `${india[1]} ${india[2]}` : phone;
}

function valuesOf(guest: GuestView): Values {
  return {
    name: guest.name,
    phone: phoneForInput(guest.phone),
    email: guest.email ?? "",
    side: guest.side,
    allowedCount: String(guest.allowedCount),
    notes: guest.notes ?? "",
    invitedEventIds: guest.invitedEvents.map((event) => event.id),
  };
}

const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

/**
 * Add or edit a household (PRD "Guest record", key flow F5 step 1): name,
 * phone, email, side, how many are invited and which events. A new
 * household starts with the events on the wedding day ticked (decision 80).
 */
export function GuestForm({
  guest,
  events,
  defaultEventIds,
}: {
  guest?: GuestView;
  events: EventChoice[];
  /** Ticked for a new household: the events on the wedding date. */
  defaultEventIds: string[];
}) {
  const router = useRouter();
  const saved = guest ? valuesOf(guest) : null;
  const [values, setValues] = useState<Values>(
    saved ?? {
      name: "",
      phone: "",
      email: "",
      side: "",
      allowedCount: "2",
      notes: "",
      invitedEventIds: defaultEventIds,
    },
  );
  const [errors, setErrors] = useState<
    Partial<Record<Field | "invitedEventIds", string>>
  >({});
  const [problem, setProblem] = useState<string | null>(null);
  const [existing, setExisting] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const changes: Record<string, unknown> = {};
  for (const field of ["name", "phone", "email", "side", "notes"] as const) {
    const value = values[field].trim();
    if (saved ? value === saved[field].trim() : value === "") continue;
    changes[field] = value;
  }
  if (!saved || values.allowedCount !== saved.allowedCount) {
    changes.allowedCount = Number(values.allowedCount);
  }
  if (!saved || !sameSet(values.invitedEventIds, saved.invitedEventIds)) {
    changes.invitedEventIds = values.invitedEventIds;
  }
  const hasChanges = !guest || Object.keys(changes).length > 0;
  const cancelHref = guest ? `/guests/${guest.id}` : "/guests";

  function update(field: Field, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    if (field === "phone") setExisting(null);
  }

  function toggleEvent(id: string, on: boolean) {
    setValues((current) => ({
      ...current,
      invitedEventIds: on
        ? [...current.invitedEventIds, id]
        : current.invitedEventIds.filter((eventId) => eventId !== id),
    }));
    setErrors((current) => ({ ...current, invitedEventIds: undefined }));
  }

  function focus(field: string) {
    const target =
      field === "invitedEventIds"
        ? document.querySelector<HTMLInputElement>('input[name="event"]')
        : document.getElementsByName(field)[0];
    target?.focus();
  }

  async function onSubmit(submitted: FormEvent<HTMLFormElement>) {
    submitted.preventDefault();
    if (!hasChanges) return;
    setProblem(null);
    setExisting(null);
    setPending(true);
    try {
      if (guest) {
        await patchJson<GuestView>(`/api/v1/guests/${guest.id}`, changes);
        router.push(`/guests/${guest.id}`);
      } else {
        // Required fields are always sent, so the server names missing ones.
        const created = await postJson<GuestView>("/api/v1/guests", {
          ...changes,
          name: values.name.trim(),
          phone: values.phone.trim(),
          side: values.side,
        });
        router.push(`/guests/${created.id}`);
      }
      router.refresh();
    } catch (error) {
      setPending(false);
      if (error instanceof ApiError && error.code === "PHONE_EXISTS") {
        setErrors({
          phone: "A household with this phone is already on the list",
        });
        setExisting(String(error.details?.guestId ?? ""));
        focus("phone");
      } else if (
        error instanceof ApiError &&
        error.code === "VALIDATION_FAILED"
      ) {
        const fields = (error.details?.fields ?? {}) as typeof errors;
        setErrors(fields);
        const first = FIELDS.find((name) => fields[name]);
        if (first) focus(first);
        else setProblem(problemMessage(error));
      } else {
        setProblem(problemMessage(error));
      }
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {problem && <FormAlert title={problem} />}

      <TextField
        label="Household name"
        name="name"
        autoComplete="off"
        placeholder="e.g. Ramesh Sharma family"
        hint="The main guest, as the invitation will greet them."
        value={values.name}
        error={errors.name}
        onChange={(event) => update("name", event.target.value)}
      />

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <TextField
            label="Phone"
            name="phone"
            type="text"
            inputMode="tel"
            autoComplete="off"
            placeholder="98765 43210"
            hint="For WhatsApp invitations."
            value={values.phone}
            error={errors.phone}
            onChange={(event) => update("phone", event.target.value)}
          />
          {existing && (
            <Link
              href={`/guests/${existing}`}
              className="mt-1 inline-block rounded-control text-small font-medium text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent"
            >
              Open that household
            </Link>
          )}
        </div>
        <TextField
          label="Email (optional)"
          name="email"
          type="email"
          autoComplete="off"
          placeholder="name@example.com"
          hint="For email invitations."
          value={values.email}
          error={errors.email}
          onChange={(event) => update("email", event.target.value)}
        />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <SelectField
          label="Side"
          name="side"
          value={values.side}
          onChange={(value) => update("side", value)}
          error={errors.side}
          options={[
            ...(values.side ? [] : [{ value: "", label: "Choose a side" }]),
            { value: "BRIDE", label: SIDE_LABELS.BRIDE },
            { value: "GROOM", label: SIDE_LABELS.GROOM },
          ]}
        />
        <SelectField
          label="People invited"
          name="allowedCount"
          value={values.allowedCount}
          onChange={(value) => update("allowedCount", value)}
          error={errors.allowedCount}
          hint="The main guest plus everyone coming with them."
          options={COUNTS.map((n) => ({
            value: String(n),
            label: n === 1 ? "1 person" : `${n} people`,
          }))}
        />
      </div>

      <fieldset aria-describedby="events-help">
        <legend className="text-small font-medium text-text">Invited to</legend>
        {events.length === 0 ? (
          <p className="mt-1.5 text-small text-text-muted">
            Add the wedding&apos;s events first, then invite households to them.{" "}
            <Link
              href="/events/new"
              className="rounded-control font-medium text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent"
            >
              Add an event
            </Link>
          </p>
        ) : (
          <ul className="mt-1.5 grid gap-1 sm:grid-cols-2">
            {events.map((event) => (
              <li key={event.id}>
                <label className="flex min-h-11 items-center gap-3 rounded-control px-1 text-text hover:bg-accent-tint">
                  <input
                    type="checkbox"
                    name="event"
                    value={event.id}
                    checked={values.invitedEventIds.includes(event.id)}
                    onChange={(e) => toggleEvent(event.id, e.target.checked)}
                    className="size-5 shrink-0 accent-accent"
                  />
                  <span className="min-w-0 wrap-anywhere">
                    {event.name}
                    <span className="ml-2 text-small text-text-muted">
                      {event.when}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
        {errors.invitedEventIds ? (
          <p id="events-help" className="mt-1.5 text-small text-danger">
            {errors.invitedEventIds}
          </p>
        ) : (
          <p id="events-help" className="mt-1.5 text-small text-text-muted">
            They&apos;ll see only these events on their invitation.
          </p>
        )}
      </fieldset>

      <TextAreaField
        label="Notes (optional)"
        name="notes"
        maxLength={2000}
        value={values.notes}
        onChange={(value) => update("notes", value)}
        error={errors.notes}
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <button
          type="submit"
          disabled={pending || !hasChanges}
          aria-busy={pending}
          className={buttonClass()}
        >
          {pending ? "Saving…" : guest ? "Save changes" : "Add household"}
        </button>
        <Link href={cancelHref} className={buttonClass("secondary")}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
