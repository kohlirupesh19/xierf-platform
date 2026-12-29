import Link from 'next/link';
import { Mail, MapPin, Phone, Wrench } from 'lucide-react';
import { getPublisher, listMainWebsitePolicies } from '@/lib/api';
import { mailtoHref } from '@/lib/urls';
import { PolicyLayout } from '@/components/PolicyLayout';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Contact Us',
  description: 'Official editorial and technical contact information for XIERF.',
};

export default async function ContactPage() {
  const [publisher, pages] = await Promise.all([getPublisher(), listMainWebsitePolicies()]);

  const emails = [
    { label: 'General Inquiries', email: publisher?.generalEmail, icon: Mail },
    { label: 'Technical Website Inquiries', email: publisher?.technicalEmail, icon: Wrench },
  ].flatMap(({ label, email, icon }) => {
    const href = mailtoHref(email);
    return href ? [{ label, email, icon, href }] : [];
  });
  const hasAnyContact = emails.length > 0 || Boolean(publisher?.phone || publisher?.address);

  return (
    <PolicyLayout
      title="Contact Us"
      subtitle="Official editorial office, publication, and technical support contacts."
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'Contact', href: '/contact' },
      ]}
      pages={pages}
    >
      <div className="space-y-8">
        {!hasAnyContact ? (
          <div className="rounded border border-border-hairline bg-surface p-8">
            <h2 className="font-serif text-xl font-semibold text-navy-950">
              Contact Information Pending Configuration
            </h2>
            <p className="mt-2 font-body text-sm text-ink-muted">
              Official email addresses and editorial office contact details will appear here once configured by an authorized administrator. No placeholder addresses or phone numbers are displayed.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            {emails.map(({ label, email, icon: Icon, href }) => (
              <div key={label} className="rounded border border-border-hairline bg-white p-5">
                <Icon className="h-5 w-5 text-navy-800" aria-hidden="true" />
                <h2 className="mt-3 font-sans text-sm font-semibold text-navy-950">{label}</h2>
                <a href={href} className="mt-1 block break-all font-body text-sm text-accent-blue hover:underline">
                  {email}
                </a>
              </div>
            ))}
            {publisher?.phone && (
              <div className="rounded border border-border-hairline bg-white p-5">
                <Phone className="h-5 w-5 text-navy-800" aria-hidden="true" />
                <h2 className="mt-3 font-sans text-sm font-semibold text-navy-950">Phone</h2>
                <p className="mt-1 font-body text-sm text-ink">{publisher.phone}</p>
              </div>
            )}
            {publisher?.address && (
              <div className="rounded border border-border-hairline bg-white p-5">
                <MapPin className="h-5 w-5 text-navy-800" aria-hidden="true" />
                <h2 className="mt-3 font-sans text-sm font-semibold text-navy-950">Office Address</h2>
                <p className="mt-1 whitespace-pre-line font-body text-sm text-ink">{publisher.address}</p>
              </div>
            )}
          </div>
        )}

        <section className="rounded border border-border-hairline bg-surface p-6">
          <h2 className="font-serif text-xl font-semibold text-navy-950">
            Manuscript Submissions
          </h2>
          <p className="mt-1.5 font-body text-sm text-ink-muted">
            Each journal has its own editorial office and submission address. Choose your journal to see how to submit.
          </p>
          <div className="mt-4">
            <Link
              href="/journals"
              className="inline-flex rounded border border-border-hairline bg-white px-5 py-2.5 font-sans text-xs font-medium text-navy-900 hover:bg-surface"
            >
              Browse Journals
            </Link>
          </div>
        </section>
      </div>
    </PolicyLayout>
  );
}
