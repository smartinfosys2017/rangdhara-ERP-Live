import { Container } from "@/components/common/container";
import { isMenuActiveBySlug } from "@/lib/module-access";
import { redirect } from "next/navigation";

import ProductionGroupList from "../components/production-group-list";

export const metadata = {
  title: "Production Data Grouped by Machine",
  description: "Production records grouped by machine.",
};

export default async function Page() {
  const active = await isMenuActiveBySlug("reports");

  if (!active) {
    redirect("/404");
  }

  return (
    <Container>
      <ProductionGroupList />
    </Container>
  );
}
