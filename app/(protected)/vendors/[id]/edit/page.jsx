import { EntityEditPage } from "../../../customers/entity-edit-page";

export const metadata = {
  title: "Edit Vendor",
  description: "Edit vendor details.",
};

export default function EditVendorPage() {
  return <EntityEditPage entityType="vendor" />;
}
