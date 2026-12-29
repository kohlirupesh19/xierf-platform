import type { Metadata } from 'next';
import { PortalLoginForm } from '@/components/PortalLoginForm';

export const metadata: Metadata = { title: 'Sign in' };

export default function LoginPage() {
  return <PortalLoginForm />;
}
