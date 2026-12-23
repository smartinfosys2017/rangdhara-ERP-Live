import { Container } from "@/components/common/container";
import { isMenuActiveBySlug } from "@/lib/module-access";
import { redirect } from "next/navigation";
import ShiftList from "./components/shift-list";

export const metadata = {
  title: "Shift",
  description: "Manage Shift.",
};

export default async function Page() {
  const active = await isMenuActiveBySlug("shift");

  if (!active) {
    redirect("/404");
  }
  return (
    <>
      <Container>
        <ShiftList />
      </Container>
    </>
  );
}