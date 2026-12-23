import { Container } from "@/components/common/container";
import { isMenuActiveBySlug } from "@/lib/module-access";
import { redirect } from "next/navigation";
import QuestionList from "./components/question-list";

export const metadata = {
  title: "Question",
  description: "Manage Question.",
};

export default async function Page() {
  const active = await isMenuActiveBySlug("question");
  
  if (!active) {
    redirect("/404");
  }
  return (
    <>
      <Container>
        <QuestionList />
      </Container>
    </>
  );
}