import { Container } from "@/components/common/container";

import { isMenuActiveBySlug } from "@/lib/module-access";
import { redirect } from "next/navigation";

import RepostsList from "./components/reports-list";

export const metadata = {
  title: "Reports",
  description: "Manage Reports.",
};

export default async function Page() {
  const active = await isMenuActiveBySlug("reports");

  if (!active) {
    redirect("/404");
  }
  return (
    <>
      <Container>
        <RepostsList />
      </Container>
    </>
  );
}