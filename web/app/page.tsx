import { loadOrder } from "../lib/load-order";
import { FinalPayout, ClaimHolders, LinkedPayments, OrderHeader, Shell, StageNav } from "./components";
import { TransactionLookup } from "./transaction-lookup";

export default async function BuyerPage({ searchParams }: { searchParams: Promise<{ stage?: string | string[] }> }) {
  const loaded = await loadOrder((await searchParams).stage);
  const { order } = loaded;
  return (
    <Shell title="Buyer workspace" subtitle="Sample order" current="buyer" stage={order.status} loaded={loaded}>
      <section className="hero-card" aria-labelledby="order-title">
        <OrderHeader order={order} />
        <StageNav order={order} base="/" />
        {order.status === "Ordered" && <p>Order created. The payment term begins when the carrier confirms shipment.</p>}
        {order.status === "Shipped" && <p>Shipment recorded. Suppliers can transfer claims against linked purchase orders, and the buyer can accept after inspection.</p>}
        <p className="muted">The stage buttons preview the fixture. Live order actions depend on the deployed validator.</p>
      </section>
      <ClaimHolders order={order} />
      <LinkedPayments order={order} />
      <FinalPayout order={order} />
      <TransactionLookup />
    </Shell>
  );
}
