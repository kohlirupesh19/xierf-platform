import { PortalLoginForm } from '@/components/PortalLoginForm';

export default function ChiefEditorLoginPage() {
  return (
    <PortalLoginForm
      config={{
        badge: 'Journal Administration',
        portalTitle: 'Chief Editor Portal',
        portalSubtitle: 'Sign in to manage your assigned journals, editorial teams, and decisions.',
        defaultRedirect: '/editorial',
        showUsernameRecovery: true,
      }}
    />
  );
}
