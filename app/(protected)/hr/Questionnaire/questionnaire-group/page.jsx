import { redirect } from "next/navigation";

import { Container } from "@/components/common/container";
import { isMenuActiveBySlug } from "@/lib/module-access";
import QuestionnaireGroupList from "./components/questionnaire-group-list";

export const metadata = {
  title: "Questionnaire Group",
  description: "Manage Questionnaire Group.",
};

export default async function Page() {
  const active = await isMenuActiveBySlug("questionnaire-category");

  if (!active) {
    redirect("/404");
  }

  return (
    <Container>
      <QuestionnaireGroupList />
    </Container>
  );
}
