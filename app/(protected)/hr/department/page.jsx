import { Container } from '@/components/common/container';
import DepartmentList from './components/department-list';
import { isMenuActiveBySlug } from "@/lib/module-access";
import { redirect } from "next/navigation";

export const metadata = {
  title: 'Departments',
  description: 'Manage departments.',
};

export default async function Page() {
  const active = await isMenuActiveBySlug("department");
  
    if (!active) {
      redirect("/404");
    }
  return (
    <>
      <Container>
        <DepartmentList />
      </Container>
    </>
  );
}