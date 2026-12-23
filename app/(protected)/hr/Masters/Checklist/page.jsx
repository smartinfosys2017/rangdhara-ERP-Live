import { Container } from "@/components/common/container";
import { isMenuActiveBySlug } from "@/lib/module-access";
import Checklist from "./components/checklist-list";

export const metadata = {
  title: "Checklist",
  description: "Manage Checklist.",
};

export default async function Page() {
  const active = await isMenuActiveBySlug("checklist");

  return (
    <>
      <Container>
        <Checklist />
      </Container>
    </>
  );
}