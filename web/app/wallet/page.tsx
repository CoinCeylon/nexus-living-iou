import { WalletPanel } from "./wallet-panel";

export default function WalletPage() {
  return (
    <main>
      <header className="page-header">
        <div><h1>Wallet</h1><p className="muted">Connect Lace on Preprod and send a test ADA transfer.</p></div>
      </header>
      <WalletPanel />
    </main>
  );
}
