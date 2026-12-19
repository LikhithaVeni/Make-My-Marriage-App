const ceremonies = ["Haldi", "Mehendi", "Sangeet", "Pelli", "Reception"];

/** The five ceremonies the PRD plans for, as a band under the hero. */
export function CeremonyStrip() {
  return (
    <section
      aria-labelledby="ceremonies-title"
      className="border-y border-marigold/30 bg-surface px-4 py-10"
    >
      <h2
        id="ceremonies-title"
        className="text-center text-caption font-semibold tracking-widest text-text-muted uppercase"
      >
        Every ceremony, planned in one place
      </h2>
      <ul className="mt-4 flex flex-wrap justify-center gap-2">
        {ceremonies.map((name) => (
          <li
            key={name}
            className="rounded-full border border-marigold/50 bg-bg px-5 py-2 font-display text-body text-accent"
          >
            {name}
          </li>
        ))}
      </ul>
    </section>
  );
}
