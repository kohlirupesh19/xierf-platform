export function EditorialProfileImage({
  photoUrl,
  fullName,
  size = 'md',
  className = '',
}: {
  photoUrl?: string | null;
  fullName: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const sizeClass =
    size === 'sm'
      ? 'h-12 w-12 text-sm'
      : size === 'lg'
        ? 'h-24 w-24 text-lg'
        : 'h-20 w-20 text-base';

  if (photoUrl) {
    return (
      <img
        src={photoUrl}
        alt={fullName}
        width={600}
        height={600}
        loading="lazy"
        decoding="async"
        className={`${sizeClass} shrink-0 rounded border border-border-hairline object-cover object-top ${className}`}
      />
    );
  }

  const initials = fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <div
      aria-hidden="true"
      className={`${sizeClass} flex shrink-0 items-center justify-center rounded border border-border-hairline bg-surface font-serif font-semibold text-navy-900 ${className}`}
    >
      {initials}
    </div>
  );
}
