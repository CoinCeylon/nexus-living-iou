import type { Metadata } from "next";
import { FinancierDashboard } from "./financier-dashboard";

export const metadata: Metadata = { title: "Financier · Living IOU" };

export default function FinancierPage() {
  return (
    <main>
      <FinancierDashboard />
    </main>
  );
}
