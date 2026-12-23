import { Container } from "@/components/common/container";
import { isMenuActiveBySlug } from "@/lib/module-access";
import { redirect } from "next/navigation";
import QuestionnaireTypeList from "./components/questionnaire-type-list";

export const metadata = {
  title: "Questionnaire Type",
  description: "Manage Questionnaire Type.",
};

export default async function Page() {
  const active = await isMenuActiveBySlug("questionnaire-type");
  
  if (!active) {
    redirect("/404");
  }
  return (
    <>
      <Container>
        <QuestionnaireTypeList />
      </Container>
    </>
  );
}