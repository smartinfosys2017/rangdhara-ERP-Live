import { Container } from '@/components/common/container';
import { isMenuActiveBySlug } from '@/lib/module-access';
import { redirect } from 'next/navigation';

import PayHeadTypeList from './components/payhead-type-list';

export const metadata = {
  title: 'PayHead Type',
  description: 'Manage PayHead Types.',
};

export default async function Page() {
  const active = await isMenuActiveBySlug('payhead-type');

  if (!active) {
    redirect('/404');
  }

  return (
    <Container>
      <PayHeadTypeList />
    </Container>
  );
}
