import { Container } from "@/components/common/container";
import { isMenuActiveBySlug } from "@/lib/module-access";
import { redirect } from "next/navigation";
import PositionList from "./components/position-list";

export const metadata = {
  title: "Job Position/Designation",
  description: "Manage Job Position/Designation.",
};

export default async function Page() {
  const active = await isMenuActiveBySlug("position");
  
  if (!active) {
    redirect("/404");
  }
  return (
    <>
      <Container>
        <PositionList />
      </Container>      
    </>
  );
}