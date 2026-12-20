import { resolveResearchDomainImage } from './ResearchDomainImage';

export function ArticleThumbnail({
  thumbnailUrl,
  title,
  subjectCategory,
  className = '',
}: {
  thumbnailUrl?: string | null;
  title: string;
  subjectCategory?: string | null;
  className?: string;
}) {
  if (thumbnailUrl) {
    return (
      <img
        src={thumbnailUrl}
        alt={title}
        width={1000}
        height={650}
        loading="lazy"
        decoding="async"
        className={`aspect-[4/3] w-full rounded border border-border-hairline object-cover ${className}`}
      />
    );
  }

  const fallback = resolveResearchDomainImage(subjectCategory);
  return (
    <img
      src={fallback.src}
      alt={`Research domain illustration: ${subjectCategory || 'Frontier AI Models'}`}
      width={800}
      height={600}
      loading="lazy"
      decoding="async"
      className={`aspect-[4/3] w-full rounded border border-border-hairline object-cover ${className}`}
    />
  );
}
