export function AnnouncementImage({
  imageUrl,
  title,
  className = '',
}: {
  imageUrl?: string | null;
  title: string;
  className?: string;
}) {
  if (!imageUrl) return null;
  return (
    <img
      src={imageUrl}
      alt={title}
      width={800}
      height={450}
      loading="lazy"
      decoding="async"
      className={`mb-3 aspect-video w-full rounded border border-border-hairline object-cover ${className}`}
    />
  );
}
