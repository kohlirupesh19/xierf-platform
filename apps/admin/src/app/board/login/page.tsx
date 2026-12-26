import { PortalLoginForm } from '@/components/PortalLoginForm';

export default function BoardLoginPage() {
  return (
    <PortalLoginForm
      config={{
        badge: 'Editorial Board',
        portalTitle: 'Board Member Login',
        portalSubtitle: 'Sign in to view authorized journal manuscripts and submit recommendations.',
        defaultRedirect: '/board',
        showUsernameRecovery: true,
      }}
    />
  );
}
