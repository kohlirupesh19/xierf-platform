import { PortalLoginForm } from '@/components/PortalLoginForm';

export default function AuthorLoginPage() {
  return (
    <PortalLoginForm
      config={{
        badge: 'Manuscript Submissions',
        portalTitle: 'Author Workspace Login',
        portalSubtitle: 'Sign in to submit manuscripts, upload revisions, and track decisions.',
        defaultRedirect: '/author',
        registerHref: '/author/register',
        registerLabel: 'Create an Author Account',
        showUsernameRecovery: true,
      }}
    />
  );
}
