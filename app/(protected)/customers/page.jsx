import { redirect } from "next/navigation";
import { isMenuActiveBySlug } from "@/lib/module-access";

import { Container } from "@/components/common/container";

import CustomerList from "./components/customer-list";

export const metadata = {
  title: "Customers",
  description: "Manage customers.",
};

export default async function CustomersPage() {
  const active = await isMenuActiveBySlug("customers");

  if (!active) {
    redirect("/404");
  }

  return (
    <Container>
      <CustomerList entityType="customer" />
    </Container>
  );
}
