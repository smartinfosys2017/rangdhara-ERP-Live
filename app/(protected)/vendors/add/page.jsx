import { EntityAddPage } from "../../customers/entity-add-page";

export const metadata = {
  title: "Add Vendor",
  description: "Add a new vendor.",
};

export default function AddVendorPage() {
  return <EntityAddPage entityType="vendor" />;
}
