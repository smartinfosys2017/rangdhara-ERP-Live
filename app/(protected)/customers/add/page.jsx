import { EntityAddPage } from "../entity-add-page";

export const metadata = {
  title: "Add Customer",
  description: "Add a new customer.",
};

export default function AddCustomerPage() {
  return <EntityAddPage entityType="customer" />;
}
