import { redirect } from "next/navigation";
import { isMenuActiveBySlug } from "@/lib/module-access";

import { Container } from "@/components/common/container";

import CustomerList from "../customers/components/customer-list";

export const metadata = {
  title: "Vendors",
  description: "Manage vendors.",
};

export default async function VendorsPage() {
  const active =
    (await isMenuActiveBySlug("vendors")) ||
    (await isMenuActiveBySlug("customers"));

  if (!active) {
    redirect("/404");
  }

  return (
    <Container>
      <CustomerList entityType="vendor" />
    </Container>
  );
}
