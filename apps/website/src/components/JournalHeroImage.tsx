export function JournalHeroImage({
  className = '',
  alt = 'Abstract scientific computing illustration depicting layered neural manifold planes and coordinated multi-agent network topology',
}: {
  className?: string;
  alt?: string;
}) {
  return (
    <img
      src="/images/hero/ijfma-hero-scientific-computing.webp"
      alt={alt}
      width={1920}
      height={1080}
      decoding="async"
      fetchPriority="high"
      className={`aspect-video w-full object-cover object-center ${className}`}
    />
  );
}
