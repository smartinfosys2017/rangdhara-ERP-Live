import { Container } from "@/components/common/container";
import { isMenuActiveBySlug } from "@/lib/module-access";
import { redirect } from "next/navigation";
import EmployeeCandidateList from "./components/employee-candidate-list";

export const metadata = {
  title: "EmployeeCandidate",
  description: "Manage EmployeeCandidate.",
};

export default async function Page() {
  const active = await isMenuActiveBySlug("employee-candidate");
  
  if (!active) {
    redirect("/404");
  }
  return (
    <>
      <Container>
        <EmployeeCandidateList />
      </Container>
    </>
  );
}