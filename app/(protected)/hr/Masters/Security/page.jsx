import { Container } from "@/components/common/container";
import { isMenuActiveBySlug } from "@/lib/module-access";
import { redirect } from "next/navigation";
import SecurityList from "./components/security-list";

export const metadata = {
  title: "Employment Bond/Security Deposit",
  description: "Manage Employment Bond/Security Deposit.",
};

export default async function Page() {
  const active = await isMenuActiveBySlug("security");
  
  if (!active) {
    redirect("/404");
  }
  return (
    <>
      <Container>
        <SecurityList />
      </Container>
    </>
  );
}