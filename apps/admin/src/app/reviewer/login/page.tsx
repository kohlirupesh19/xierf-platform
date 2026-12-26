import { PortalLoginForm } from '@/components/PortalLoginForm';

export default function ReviewerLoginPage() {
  return (
    <PortalLoginForm
      config={{
        badge: 'Peer Review Specialist',
        portalTitle: 'Reviewer Workspace Login',
        portalSubtitle: 'Sign in to manage your assigned invitations and peer reviews.',
        defaultRedirect: '/reviewer',
        registerHref: '/reviewer/register',
        registerLabel: 'Register as a Reviewer',
        showUsernameRecovery: true,
      }}
    />
  );
}
