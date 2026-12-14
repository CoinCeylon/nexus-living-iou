import type { Metadata } from "next";
import { loadOrder } from "../../lib/load-order";
import { Shell, StageNav } from "../components";
import { FinancierView } from "./financier-view";

export const metadata: Metadata = { title: "Financier · Living IOU" };

export default async function FinancierPage({ searchParams }: { searchParams: Promise<{ stage?: string }> }) {
  const loaded = await loadOrder((await searchParams).stage);
  const { order } = loaded;
  return (
    <Shell title="Financier workspace" subtitle="Buy supplier claims early, priced on the buyer’s credit" loaded={loaded}>
      <StageNav order={order} base="/financier" />
      <FinancierView key={`${loaded.source}-${order.status}`} order={order} source={loaded.source} />
    </Shell>
  );
}
