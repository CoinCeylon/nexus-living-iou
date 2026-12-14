import type { Metadata } from "next";
import { loadOrder } from "../../lib/load-order";
import { alias } from "../../lib/order-source";
import { freshShipped, transferWindow } from "../../lib/transfer-flow";
import { ActionPanel } from "../action-panel";
import { BankOffer, Shell, StageNav } from "../components";
import { SupplierDashboard } from "./supplier-dashboard";

export const metadata: Metadata = { title: "Supplier · Living IOU" };

const suppliers = ["tier1", "tier2", "tier3"] as const;

export default async function SupplierPage({ searchParams }: { searchParams: Promise<{ stage?: string }> }) {
  const loaded = await loadOrder((await searchParams).stage);
  const { order } = loaded;
  const live = loaded.source === "chain";
  // The fixture demo starts right after shipment, before any supplier is paid.
  const demoStart = loaded.source === "fixture" && order.status === "Shipped";
  const start = demoStart ? freshShipped(order) : order;
  const window = transferWindow(order, live ? BigInt(Date.now()) : null);
  return (
    <Shell title="Supplier workspace" subtitle="Pay your suppliers with claims from the order" loaded={loaded}>
      <StageNav order={order} base="/supplier" />
      <SupplierDashboard key={`${loaded.source}-${order.status}-${order.stateRef}`} initial={start} mode={live ? "live" : loaded.source === "error" ? "unavailable" : "fixture"} demoStart={demoStart} />
      <BankOffer order={order} />
      <ActionPanel
        stage={order.status} stateRef={order.stateRef} orderId={order.orderId}
        from={window.from} until={window.until}
        suppliers={suppliers.map((role) => ({ label: alias[role], key: order.roles[role] }))}
        pos={order.childPos.map((po) => ({ id: po.id, label: po.id.endsWith("/1") ? `${alias.tier1} → ${alias.tier2}` : `${alias.tier2} → ${alias.tier3}` }))}
        doc={order.shipmentDocCommitment ?? "d0".repeat(32)}
      />
    </Shell>
  );
}
