import { Container } from '@/components/common/container';
import { isMenuActiveBySlug } from '@/lib/module-access';
import { redirect } from 'next/navigation';

import PayHeadList from './components/payhead-list';

export const metadata = {
  title: 'PayHeads',
  description: 'Manage PayHeads.',
};

export default async function Page() {
  const active = await isMenuActiveBySlug('payhead');

  if (!active) {
    redirect('/404');
  }

  return (
    <Container>
      <PayHeadList />
    </Container>
  );
}
