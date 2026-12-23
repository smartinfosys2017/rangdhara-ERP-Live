import { Container } from '@/components/common/container';
import { isMenuActiveBySlug } from '@/lib/module-access';
import { redirect } from 'next/navigation';

import EmployeeAttendanceEntryList from './components/employee-attendance-entry-list';

export const metadata = {
  title: 'Employee Attendance Entry',
  description: 'Manage Employee Attendance Entries.',
};

export default async function Page() {
  const active = await isMenuActiveBySlug('employee-attendance-entry');

  if (!active) {
    redirect('/404');
  }

  return (
    <Container>
      <EmployeeAttendanceEntryList />
    </Container>
  );
}
