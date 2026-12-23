import { Container } from '@/components/common/container';
import { isMenuActiveBySlug } from '@/lib/module-access';
import { redirect } from 'next/navigation';

import AttendanceEntryTypeList from './components/attendance-entry-type-list';

export const metadata = {
  title: 'Attendance Entry Type',
  description: 'Manage Attendance Entry Types.',
};

export default async function Page() {
  const active = await isMenuActiveBySlug('attendance-entry-type');

  if (!active) {
    redirect('/404');
  }

  return (
    <Container>
      <AttendanceEntryTypeList />
    </Container>
  );
}
