import { getJournalSettings, getPolicyPage, listPublishedPages } from '@/lib/api';
import { sanitizeHtml } from '@/lib/sanitize';
import { PolicyLayout } from '@/components/PolicyLayout';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'About the Journal',
  description: 'Mission, vision, publication model, and scholarly objectives of IJFMA.',
};

export default async function AboutPage() {
  const [settings, pages, cmsPage] = await Promise.all([
    getJournalSettings(),
    listPublishedPages(),
    getPolicyPage('about-the-journal'),
  ]);

  return (
    <PolicyLayout
      title={cmsPage?.title || `About ${settings.journalName}`}
      subtitle={
        cmsPage?.summary ||
        'Mission, vision, scholarly objectives, and publication framework of IJFMA.'
      }
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'About', href: '/about' },
        { label: cmsPage?.title || 'About the Journal', href: '/about' },
      ]}
      settings={settings}
      pages={pages}
    >
      <div className="space-y-6">
        <figure className="overflow-hidden rounded border border-border-hairline bg-surface">
          <img
            src="/images/about/ijfma-about-research.webp"
            alt="Abstract scientific editorial plate depicting harmonic mathematical contours and layered computational planes"
            width={1200}
            height={900}
            loading="lazy"
            decoding="async"
            className="aspect-[4/3] max-h-[340px] w-full object-cover"
          />
          <figcaption className="border-t border-border-hairline bg-white px-4 py-2 font-sans text-[11px] uppercase tracking-[0.05em] text-ink-muted">
            IJFMA Editorial Plate &middot; Foundational AI Theory &amp; Computational Systems
          </figcaption>
        </figure>

        <div className="rounded border border-border-hairline bg-white p-6 md:p-8">
          {cmsPage ? (
            <div
              className="academic-prose"
              dangerouslySetInnerHTML={{ __html: sanitizeHtml(cmsPage.contentHtml) }}
            />
          ) : (
            <div className="academic-prose">
              <p>
                The <strong>{settings.journalName} ({settings.journalAbbreviation})</strong> is an international, peer-reviewed, open-access online journal dedicated to original scientific research in frontier artificial intelligence models, autonomous intelligent agents, advanced machine learning, generative systems, and next-generation computational technologies.
              </p>
              <h2>Publication Model</h2>
              <ul>
                <li><strong>Frequency:</strong> {settings.publicationFrequency}</li>
                <li><strong>Language:</strong> {settings.language}</li>
                <li><strong>Peer Review:</strong> {settings.peerReviewModel}</li>
                <li><strong>Open Access:</strong> {settings.openAccessStatement}</li>
                <li><strong>Copyright:</strong> {settings.copyrightStatement}</li>
              </ul>
            </div>
          )}
        </div>
      </div>
    </PolicyLayout>
  );
}
