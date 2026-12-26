import { redirect } from 'next/navigation';

export default function EditorLoginRedirect() {
  redirect('/board/login');
}
