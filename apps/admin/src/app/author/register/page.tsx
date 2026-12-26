import { PortalRegisterForm } from '@/components/PortalRegisterForm';

export default function AuthorRegisterPage() {
  return (
    <PortalRegisterForm
      role="AUTHOR"
      title="Create an Author Account"
      subtitle="Verify your email address to submit manuscripts, upload revisions, and track editorial decisions."
      loginHref="/author/login"
    />
  );
}
