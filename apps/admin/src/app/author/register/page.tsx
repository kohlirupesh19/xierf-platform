import { PortalRegisterForm } from '@/components/PortalRegisterForm';
import { getLoginForPath } from '@/lib/role-routing';

export default function AuthorRegisterPage() {
  return (
    <PortalRegisterForm
      role="AUTHOR"
      title="Create an Author Account"
      subtitle="Verify your email address to submit manuscripts, upload revisions, and track editorial decisions."
      loginHref={getLoginForPath('/author')}
    />
  );
}
