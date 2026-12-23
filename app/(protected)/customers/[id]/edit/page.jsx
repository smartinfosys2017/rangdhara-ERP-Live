import { EntityEditPage } from "../../entity-edit-page";

export const metadata = {
  title: "Edit Customer",
  description: "Edit customer details.",
};

export default function EditCustomerPage() {
  return <EntityEditPage entityType="customer" />;
}
