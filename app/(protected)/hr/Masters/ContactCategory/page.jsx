import { Container } from "@/components/common/container";

import { isMenuActiveBySlug } from "@/lib/module-access";
import { redirect } from "next/navigation";
import ContactCategoryList from "./components/contact-category-list";

export const metadata = {
  title: "ContactCategory",
  description: "Manage ContactCategory.",
};

export default async function Page() {
  const active = await isMenuActiveBySlug("contact-category");
  
  if (!active) {
    redirect("/404");
  }
  return (
    <>
      <Container>
        <ContactCategoryList />
      </Container>
    </>
  );
}