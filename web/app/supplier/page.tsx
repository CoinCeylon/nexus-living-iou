import type { Metadata } from "next";
import { SupplierDashboard } from "./supplier-dashboard";

export const metadata: Metadata = { title: "Supplier · Living IOU" };

export default function SupplierPage() {
  return (
    <main>
      <SupplierDashboard />
    </main>
  );
}
