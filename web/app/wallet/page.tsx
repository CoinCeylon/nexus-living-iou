import type { Metadata } from "next";
import { WalletPanel } from "./wallet-panel";

export const metadata: Metadata = { title: "Wallet · Living IOU" };

export default function WalletPage() {
  return (
    <main>
      <header className="page-header">
        <div><h1>Wallet</h1><p className="muted">Connect Lace on Preprod and send a test ADA transfer.</p></div>
      </header>
      <div className="banner banner-info" role="note">Make sure Lace is set to Preprod — Preview also reports as testnet, and its transactions won't appear on the Preprod explorer.</div>
      <WalletPanel />
    </main>
  );
}
