import { MeshTxBuilder, type Protocol, type UTxO } from "@meshsdk/core";

/** Build an unsigned test ADA transfer. The connected wallet signs and submits it. */
export function buildPreprodTransfer(input: {
  utxos: UTxO[];
  changeAddress: string;
  recipientAddress: string;
  lovelace: string;
  protocolParameters: Protocol;
}) {
  const { utxos, changeAddress, recipientAddress, lovelace } = input;
  if (![changeAddress, recipientAddress].every((address) => address.startsWith("addr_test1"))) {
    throw new Error("Use Preprod test addresses");
  }
  if (!/^[1-9][0-9]*$/.test(lovelace)) throw new Error("Enter a positive integer amount in lovelace");
  if (utxos.length === 0) throw new Error("The wallet has no spendable outputs");

  return new MeshTxBuilder({ network: "preprod", params: input.protocolParameters })
    .txOut(recipientAddress, [{ unit: "lovelace", quantity: lovelace }])
    .changeAddress(changeAddress)
    .selectUtxosFrom(utxos)
    .complete();
}
