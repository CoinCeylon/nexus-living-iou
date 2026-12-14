import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppShell } from "./app-shell";
import "./styles.css";

export const metadata: Metadata = {
  title: "Living IOU",
  description: "Buyer, supplier and financier workspaces for Living IOU purchase orders.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body><AppShell>{children}</AppShell></body></html>;
}
