"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";

import { FormAlert } from "@/components/auth/FormAlert";
import { problemMessage } from "@/components/members/problem-message";
import { Badge } from "@/components/ui/Badge";
import { buttonClass } from "@/components/ui/ButtonLink";
import { ApiError, postForm, postJson } from "@/lib/api-client";
import { formatPhone } from "@/lib/format";
import { SIDE_LABELS } from "@/lib/guest-labels";
import type { ImportPreview, ImportRow } from "@/modules/guests";

const FIELD_LABELS: Record<string, string> = {
  name: "Name",
  phone: "Phone",
  email: "Email",
  side: "Side",
  allowedCount: "People",
  events: "Events",
  notes: "Notes",
};

/** Long lists show this many rows, then "and N more". */
const SHOWN = 100;

const households = (n: number) =>
  `${n.toLocaleString("en-IN")} ${n === 1 ? "household" : "households"}`;
const people = (n: number) => (n === 1 ? "1 person" : `${n} people`);

/**
 * PRD key flow F5 step 2 (Admin): choose an Excel or CSV file, see each row
 * as ready, already on the list or needing a fix, choose what happens to
 * households already on the list, then import (API Design "Import").
 */
export function GuestImport({
  events,
  weddingDayEvents,
}: {
  events: { id: string; name: string }[];
  /** Names of the events rows without events are invited to. */
  weddingDayEvents: string[];
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [onDuplicate, setOnDuplicate] = useState<"SKIP" | "UPDATE">("SKIP");
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<{
    created: number;
    updated: number;
    skipped: number;
  } | null>(null);

  const eventName = new Map(events.map((event) => [event.id, event.name]));
  const rows = (status: ImportRow["status"]) =>
    preview?.rows.filter((row) => row.status === status) ?? [];
  const ready = rows("valid");
  const duplicates = rows("duplicate");
  const broken = rows("error");
  const toSave = [...ready, ...(onDuplicate === "UPDATE" ? duplicates : [])];

  function reset() {
    setPreview(null);
    setDone(null);
    setProblem(null);
    setFileName(null);
    setOnDuplicate("SKIP");
    if (fileRef.current) fileRef.current.value = "";
  }

  async function check(submitted: FormEvent<HTMLFormElement>) {
    submitted.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setProblem("Choose an Excel or CSV file first.");
      fileRef.current?.focus();
      return;
    }
    setPending(true);
    setProblem(null);
    try {
      const form = new FormData();
      form.append("file", file);
      setPreview(
        await postForm<ImportPreview>("/api/v1/guests/import/preview", form),
      );
      setFileName(file.name);
    } catch (error) {
      setProblem(problemMessage(error));
    } finally {
      setPending(false);
    }
  }

  async function save() {
    setPending(true);
    setProblem(null);
    try {
      const result = await postJson<{
        created: number;
        updated: number;
        skipped: number;
      }>("/api/v1/guests/import/commit", {
        rows: [...ready, ...duplicates].map((row) => row.guest),
        onDuplicate,
      });
      setDone(result);
      router.refresh();
    } catch (error) {
      setProblem(
        error instanceof ApiError && error.code === "VALIDATION_FAILED"
          ? "The guest list or events changed since the check. Choose the file again to check it once more."
          : problemMessage(error),
      );
    } finally {
      setPending(false);
    }
  }

  if (done) {
    const parts = [
      `Added ${households(done.created)}.`,
      done.updated > 0 && `Updated ${households(done.updated)}.`,
      done.skipped > 0 &&
        `Skipped ${households(done.skipped)} already on the list.`,
    ].filter(Boolean);
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="font-medium text-success">
          {parts.join(" ")}
        </p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link href="/guests" className={buttonClass()}>
            Go to the guest list
          </Link>
          <button
            type="button"
            onClick={reset}
            className={buttonClass("secondary")}
          >
            Import another file
          </button>
        </div>
      </div>
    );
  }

  if (!preview) {
    return (
      <form onSubmit={check} noValidate className="flex flex-col gap-5">
        {problem && <FormAlert title={problem} />}
        <div>
          <label
            htmlFor="import-file"
            className="text-small font-medium text-text"
          >
            Excel or CSV file
          </label>
          <input
            ref={fileRef}
            id="import-file"
            name="file"
            type="file"
            accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            aria-describedby="import-file-help"
            onChange={() => setProblem(null)}
            className="mt-1.5 block w-full min-w-0 rounded-control border border-border bg-surface p-2 text-small text-text file:mr-3 file:min-h-9 file:rounded-control file:border-0 file:bg-accent-tint file:px-3 file:font-medium file:text-accent focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-accent"
          />
          <p
            id="import-file-help"
            className="mt-1.5 text-small text-text-muted"
          >
            .xlsx or .csv, up to 2 MB and 3,000 households. Nothing is saved
            until you check the rows.
          </p>
        </div>
        <button
          type="submit"
          disabled={pending}
          aria-busy={pending}
          className={`self-start ${buttonClass()}`}
        >
          {pending ? "Checking…" : "Check the file"}
        </button>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <p className="text-small wrap-anywhere text-text-muted">
          Checked <span className="font-medium text-text">{fileName}</span>
        </p>
        <dl className="flex flex-wrap gap-x-6 gap-y-2" aria-label="File check">
          {(
            [
              ["Ready to add", ready.length],
              ["Already on the list", duplicates.length],
              ["Need fixing", broken.length],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="flex items-baseline gap-2">
              <dt className="text-small text-text-muted">{label}</dt>
              <dd className="font-display text-heading text-text">
                {value.toLocaleString("en-IN")}
              </dd>
            </div>
          ))}
        </dl>
        {preview.missingColumns.includes("Events") && (
          <p className="text-small text-text-muted">
            The file has no Events column, so every household is invited to{" "}
            {weddingDayEvents.join(", ") || "the wedding-day events"}. You can
            change events on the guest list afterwards.
          </p>
        )}
      </div>

      {broken.length > 0 && (
        <section aria-labelledby="broken-title" className="flex flex-col gap-2">
          <h2 id="broken-title" className="font-medium text-danger">
            Need fixing: these rows won&apos;t be imported
          </h2>
          <p className="text-small text-text-muted">
            Fix them in the file and check it again, or import the rest now and
            add these by hand.
          </p>
          <ul className="divide-y divide-border">
            {broken.slice(0, SHOWN).map((row) => (
              <li key={row.row} className="py-2 text-small">
                <p className="font-medium wrap-anywhere text-text">
                  Row {row.row}
                  {row.values.name && ` · ${row.values.name}`}
                </p>
                <ul className="mt-1 flex flex-col gap-0.5">
                  {Object.entries(row.errors).map(([field, reason]) => (
                    <li key={field} className="wrap-anywhere text-danger">
                      {FIELD_LABELS[field] ?? field}: {reason}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
          {broken.length > SHOWN && (
            <p className="text-small text-text-muted">
              and {broken.length - SHOWN} more
            </p>
          )}
        </section>
      )}

      {duplicates.length > 0 && (
        <section
          aria-labelledby="duplicate-title"
          className="flex flex-col gap-2"
        >
          <h2 id="duplicate-title" className="font-medium text-text">
            Already on the list (same phone)
          </h2>
          <ul className="divide-y divide-border">
            {duplicates.slice(0, SHOWN).map((row) => (
              <li key={row.row} className="py-2 text-small wrap-anywhere">
                <span className="text-text-muted">Row {row.row} · </span>
                <span className="font-medium text-text">{row.guest?.name}</span>
                <span className="text-text-muted"> is on the list as </span>
                <Link
                  href={`/guests/${row.existing?.id}`}
                  className="rounded-control font-medium text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent"
                >
                  {row.existing?.name}
                </Link>
              </li>
            ))}
          </ul>
          {duplicates.length > SHOWN && (
            <p className="text-small text-text-muted">
              and {duplicates.length - SHOWN} more
            </p>
          )}
          <fieldset className="mt-2">
            <legend className="text-small font-medium text-text">
              What should happen to them?
            </legend>
            {(
              [
                ["SKIP", "Skip them and keep the list as it is"],
                [
                  "UPDATE",
                  "Update them with the file's name, side, people and email, and add the file's events",
                ],
              ] as const
            ).map(([value, label]) => (
              <label
                key={value}
                className="mt-1 flex min-h-11 items-center gap-3 rounded-control px-1 text-small text-text hover:bg-accent-tint"
              >
                <input
                  type="radio"
                  name="onDuplicate"
                  value={value}
                  checked={onDuplicate === value}
                  onChange={() => setOnDuplicate(value)}
                  className="size-5 shrink-0 accent-accent"
                />
                {label}
              </label>
            ))}
          </fieldset>
        </section>
      )}

      {ready.length > 0 && (
        <details className="group">
          <summary className="min-h-11 cursor-pointer content-center rounded-control font-medium text-accent focus-visible:outline-2 focus-visible:outline-accent">
            Show the {households(ready.length)} to add
          </summary>
          <ul className="divide-y divide-border">
            {ready.slice(0, SHOWN).map((row) => (
              <li key={row.row} className="py-2 text-small wrap-anywhere">
                <span className="block font-medium text-text">
                  {row.guest?.name}
                </span>
                <span className="block text-text-muted">
                  {row.guest && SIDE_LABELS[row.guest.side]} ·{" "}
                  {people(row.guest?.allowedCount ?? 1)} ·{" "}
                  <span className="whitespace-nowrap">
                    {formatPhone(row.guest?.phone ?? "")}
                  </span>
                </span>
                <span className="mt-1 flex flex-wrap gap-1">
                  {row.guest?.invitedEventIds.map((id) => (
                    <Badge key={id}>{eventName.get(id) ?? "Event"}</Badge>
                  ))}
                </span>
              </li>
            ))}
          </ul>
          {ready.length > SHOWN && (
            <p className="text-small text-text-muted">
              and {ready.length - SHOWN} more
            </p>
          )}
        </details>
      )}

      {problem && <FormAlert title={problem} />}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <button
          type="button"
          onClick={save}
          disabled={pending || toSave.length === 0}
          aria-busy={pending}
          className={buttonClass()}
        >
          {pending
            ? "Importing…"
            : toSave.length === 0
              ? "Nothing to import"
              : `Import ${households(toSave.length)}`}
        </button>
        <button
          type="button"
          onClick={reset}
          disabled={pending}
          className={buttonClass("secondary")}
        >
          Choose another file
        </button>
      </div>
    </div>
  );
}
