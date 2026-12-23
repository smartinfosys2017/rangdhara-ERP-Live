import { Container } from "@/components/common/container";
import { isMenuActiveBySlug } from "@/lib/module-access";
import { redirect } from "next/navigation";
import QuestionnaireCategoryList from "./components/questionnaire-category-list";

export const metadata = {
  title: "Questionnaire Category",
  description: "Manage Questionnaire Category.",
};

export default async function Page() {
  const active = await isMenuActiveBySlug("questionnaire-category");
  
  if (!active) {
    redirect("/404");
  }
  return (
    <>
      <Container>
        <QuestionnaireCategoryList />
      </Container>
    </>
  );
}