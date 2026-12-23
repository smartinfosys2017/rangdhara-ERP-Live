import { Container } from "@/components/common/container";
import { isMenuActiveBySlug } from "@/lib/module-access";
import { redirect } from "next/navigation";
import BreakTimeList from "./components/break-time-list";

export const metadata = {
  title: "Rest/Break Time",
  description: "Manage Rest/Break Time.",
};

export default async function Page() {
  const active = await isMenuActiveBySlug("breaktime");

  if (!active) {
    redirect("/404");
  }
  return (
    <>
      <Container>
        <BreakTimeList />
      </Container>
    </>
  );
}
