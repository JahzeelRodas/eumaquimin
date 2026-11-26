import type { Metadata } from 'next';
import { ProfileView } from '@/features/auth/profile-view';

export const metadata: Metadata = { title: 'Mi perfil' };

export default function ProfilePage(): React.JSX.Element {
  return <ProfileView />;
}
