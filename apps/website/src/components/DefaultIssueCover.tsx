export function DefaultIssueCover({
  title,
  volumeNumber,
  issueNumber,
  publicationYear,
  publicationDateFormatted,
  journalName = 'International Journal of Frontier Models and Agents',
  journalAbbreviation = 'IJFMA',
  issnOnline,
  isSpecialIssue = false,
  className = '',
}: {
  title: string;
  volumeNumber: number;
  issueNumber: number;
  publicationYear: number;
  publicationDateFormatted?: string | null;
  journalName?: string;
  journalAbbreviation?: string;
  issnOnline?: string | null;
  isSpecialIssue?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`relative flex aspect-[3/4] w-full max-w-[260px] flex-col justify-between overflow-hidden rounded border border-border-hairline bg-navy-900 p-6 text-white ${className}`}
    >
      <img
        src="/images/journal-covers/default-issue-cover-bg.webp"
        alt=""
        aria-hidden="true"
        width={1200}
        height={1600}
        loading="lazy"
        decoding="async"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover"
      />
      <div className="relative z-10 flex items-start justify-between gap-2 border-b border-white/20 pb-3">
        <div>
          {issnOnline && (
            <p className="font-sans text-[10px] font-semibold uppercase tracking-[0.06em] text-[#B5C8E5]">
              ISSN {issnOnline}
            </p>
          )}
          <p className="font-sans text-[11px] font-semibold uppercase tracking-[0.06em] text-white">
            Volume {volumeNumber} &middot; Issue {issueNumber}
          </p>
        </div>
        <span className="rounded border border-gold-500/80 bg-navy-950/60 px-1.5 py-0.5 font-sans text-[10px] font-semibold uppercase tracking-[0.05em] text-[#E6D5B0]">
          Open Access
        </span>
      </div>

      <div className="relative z-10 my-auto py-4">
        <p className="font-sans text-[10px] font-semibold uppercase tracking-[0.08em] text-[#E6D5B0]">
          {isSpecialIssue ? 'Special Theme Issue' : `${journalAbbreviation} Issue`}
        </p>
        <h3 className="mt-2 font-serif text-lg font-semibold leading-snug text-white line-clamp-4">
          {title}
        </h3>
        <div className="mt-4 h-[2px] w-10 bg-gold-500" aria-hidden="true" />
      </div>

      <div className="relative z-10 flex items-end justify-between border-t border-white/20 pt-3">
        <div className="min-w-0 pr-2">
          <p className="truncate font-sans text-[10px] uppercase tracking-[0.05em] text-[#D2DFEE]">
            {journalName}
          </p>
        </div>
        <p className="shrink-0 font-sans text-[11px] font-medium text-[#D2DFEE]">
          {publicationDateFormatted || publicationYear}
        </p>
      </div>
    </div>
  );
}
