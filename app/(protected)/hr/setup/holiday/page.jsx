import { redirect } from "next/navigation";
import { Container } from "@/components/common/container";
import { isMenuActiveBySlug } from "@/lib/module-access";
import HolidayList from "./components/holiday-list";

export const metadata = {
  title: "Holiday",
  description: "Manage holidays under HR Setup.",
};

/**
 * Holiday master page (/hr/setup/holiday).
 * Breadcrumb and toolbar title are rendered automatically from MENU_SIDEBAR by Demo6Layout.
 */
export default async function Page() {
  const active = await isMenuActiveBySlug("holiday");

  if (!active) {
    redirect("/404");
  }

  return (
    <Container>
      <HolidayList />
    </Container>
  );
}
