import { PortalRegisterForm } from '@/components/PortalRegisterForm';
import { getLoginForPath } from '@/lib/role-routing';

export default function ReviewerRegisterPage() {
  return (
    <PortalRegisterForm
      role="REVIEWER"
      title="Register as a Peer Reviewer"
      subtitle="Verify your email address to become eligible for peer-review invitations across XIERF journals."
      loginHref={getLoginForPath('/reviewer')}
    />
  );
}
