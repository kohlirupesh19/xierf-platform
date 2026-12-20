export const RESEARCH_DOMAIN_IMAGES: Record<string, { src: string; alt: string }> = {
  'frontier-ai-models': {
    src: '/images/research-domains/frontier-ai-models.webp',
    alt: 'Layered isometric attention planes representing frontier AI foundation models',
  },
  'agentic-ai': {
    src: '/images/research-domains/agentic-ai-systems.webp',
    alt: 'Structured multi-agent coordination network representing agentic AI systems',
  },
  'advanced-machine-learning': {
    src: '/images/research-domains/advanced-machine-learning.webp',
    alt: 'Optimization contour landscape and gradient trajectory representing advanced machine learning',
  },
  'generative-ai': {
    src: '/images/research-domains/generative-ai.webp',
    alt: 'Gaussian cloud transforming into structured harmonic manifolds representing generative AI',
  },
  'embodied-physical-intelligence': {
    src: '/images/research-domains/embodied-intelligence.webp',
    alt: 'Kinematic trajectory arc and sensor frustum representing embodied intelligence',
  },
  'explainable-trustworthy-ai': {
    src: '/images/research-domains/trustworthy-ai.webp',
    alt: 'Refracting attribution prism and verification rings representing trustworthy AI',
  },
  'ai-systems-infrastructure': {
    src: '/images/research-domains/ai-systems-engineering.webp',
    alt: 'Isometric distributed compute nodes representing AI systems and infrastructure',
  },
  'ai-for-cybersecurity': {
    src: '/images/research-domains/ai-cybersecurity.webp',
    alt: 'Hexagonal defense lattice highlighting anomaly detection for AI cybersecurity',
  },
  'scientific-industrial-ai': {
    src: '/images/research-domains/scientific-ai.webp',
    alt: 'Potential flow streamlines around a cylindrical boundary representing scientific AI',
  },
  'computational-intelligence': {
    src: '/images/research-domains/computational-intelligence.webp',
    alt: 'Orbital elliptical geometry and polyhedral lattice representing computational intelligence',
  },
};

export function resolveResearchDomainImage(
  domainIdOrCategory?: string | null,
): { src: string; alt: string } {
  if (!domainIdOrCategory) {
    return RESEARCH_DOMAIN_IMAGES['frontier-ai-models'];
  }
  const direct = RESEARCH_DOMAIN_IMAGES[domainIdOrCategory];
  if (direct) return direct;

  const key = domainIdOrCategory.toLowerCase();
  if (key.includes('agent')) return RESEARCH_DOMAIN_IMAGES['agentic-ai'];
  if (key.includes('machine learning') || key.includes('reinforcement') || key.includes('federated')) {
    return RESEARCH_DOMAIN_IMAGES['advanced-machine-learning'];
  }
  if (key.includes('generat') || key.includes('diffusion') || key.includes('retrieval')) {
    return RESEARCH_DOMAIN_IMAGES['generative-ai'];
  }
  if (key.includes('embodied') || key.includes('robot') || key.includes('physical')) {
    return RESEARCH_DOMAIN_IMAGES['embodied-physical-intelligence'];
  }
  if (key.includes('trust') || key.includes('explain') || key.includes('safety') || key.includes('fairness')) {
    return RESEARCH_DOMAIN_IMAGES['explainable-trustworthy-ai'];
  }
  if (key.includes('system') || key.includes('infra') || key.includes('edge') || key.includes('cloud')) {
    return RESEARCH_DOMAIN_IMAGES['ai-systems-infrastructure'];
  }
  if (key.includes('cyber') || key.includes('security') || key.includes('adversarial')) {
    return RESEARCH_DOMAIN_IMAGES['ai-for-cybersecurity'];
  }
  if (key.includes('scientific') || key.includes('industrial') || key.includes('climate') || key.includes('health')) {
    return RESEARCH_DOMAIN_IMAGES['scientific-industrial-ai'];
  }
  if (key.includes('computational') || key.includes('symbolic') || key.includes('quantum') || key.includes('evolution')) {
    return RESEARCH_DOMAIN_IMAGES['computational-intelligence'];
  }
  return RESEARCH_DOMAIN_IMAGES['frontier-ai-models'];
}

export function ResearchDomainImage({
  domainId,
  alt,
  className = '',
}: {
  domainId: string;
  alt?: string;
  className?: string;
}) {
  const asset = resolveResearchDomainImage(domainId);
  return (
    <img
      src={asset.src}
      alt={alt || asset.alt}
      width={800}
      height={600}
      loading="lazy"
      decoding="async"
      className={`aspect-[4/3] w-full object-cover ${className}`}
    />
  );
}
