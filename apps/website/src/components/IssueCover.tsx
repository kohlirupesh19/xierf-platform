import { DefaultIssueCover } from './DefaultIssueCover';

export function IssueCover({
  coverImageUrl,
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
  coverImageUrl?: string | null;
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
  if (coverImageUrl) {
    return (
      <img
        src={coverImageUrl}
        alt={`Cover for Volume ${volumeNumber}, Issue ${issueNumber}: ${title}`}
        width={1200}
        height={1600}
        loading="lazy"
        decoding="async"
        className={`aspect-[3/4] w-full max-w-[260px] rounded border border-border-hairline object-cover ${className}`}
      />
    );
  }

  return (
    <DefaultIssueCover
      title={title}
      volumeNumber={volumeNumber}
      issueNumber={issueNumber}
      publicationYear={publicationYear}
      publicationDateFormatted={publicationDateFormatted}
      journalName={journalName}
      journalAbbreviation={journalAbbreviation}
      issnOnline={issnOnline}
      isSpecialIssue={isSpecialIssue}
      className={className}
    />
  );
}
