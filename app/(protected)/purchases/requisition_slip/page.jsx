import { Container } from "@/components/common/container";

import { isMenuActiveBySlug } from "@/lib/module-access";
import { redirect } from "next/navigation";

import RequisitionSlipList from "./components/requisition-slip-list";

export const metadata = {
  title: "Requisition Slip",
  description: "Manage Requisition Slip.",
};

export default async function Page() {
  const active = await isMenuActiveBySlug("requisition_slip");
  
  if (!active) {
    redirect("/404");
  }
  return (
    <>
      <Container>
        <RequisitionSlipList />
      </Container>
    </>
  );
}
