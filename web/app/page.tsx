import { fixtureOrder, parseStage } from "../lib/order-source";
import { FinalPayout, ClaimHolders, LinkedPayments, OrderHeader, Shell, StageNav } from "./components";
import { TransactionLookup } from "./transaction-lookup";

export default async function BuyerPage({ searchParams }: { searchParams: Promise<{ stage?: string | string[] }> }) {
  const order = fixtureOrder(parseStage((await searchParams).stage));
  return (
    <Shell title="Buyer workspace" subtitle="Sample order" current="buyer" stage={order.status}>
      <section className="panel" aria-labelledby="order-title">
        <OrderHeader order={order} />
        <StageNav order={order} base="/" />
        {order.status === "Ordered" && <p>Order created. The payment term begins when the carrier confirms shipment.</p>}
        {order.status === "Shipped" && <p>Shipment recorded. Suppliers can transfer claims against linked purchase orders, and the buyer can accept after inspection.</p>}
        <p className="muted">The stage selector previews the fixture. Live order actions depend on the deployed validator.</p>
      </section>
      <ClaimHolders order={order} />
      <LinkedPayments order={order} />
      <FinalPayout order={order} />
      <TransactionLookup />
    </Shell>
  );
}
