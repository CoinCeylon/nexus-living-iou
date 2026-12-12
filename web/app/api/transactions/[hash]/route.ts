import { isTransactionHash, lookupPreprodTransaction } from "../../../../lib/blockfrost";

export async function GET(_request: Request, context: { params: Promise<{ hash: string }> }) {
  const { hash } = await context.params;
  if (!isTransactionHash(hash)) {
    return Response.json({ status: "error", message: "Enter a 64-character hexadecimal transaction hash." }, { status: 400 });
  }

  const projectId = process.env.BLOCKFROST_PREPROD_PROJECT_ID?.trim();
  if (!projectId) {
    return Response.json({ status: "error", message: "Preprod lookup needs a server-side Blockfrost project ID." }, { status: 503 });
  }

  try {
    return Response.json(await lookupPreprodTransaction(hash, projectId));
  } catch {
    return Response.json({ status: "error", message: "Blockfrost is unavailable. Try the lookup again." }, { status: 502 });
  }
}
