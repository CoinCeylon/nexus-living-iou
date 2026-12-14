import { demeterPreprodApiKey, isTransactionHash, lookupPreprodTransaction } from "../../../../lib/demeter";

export async function GET(_request: Request, context: { params: Promise<{ hash: string }> }) {
  const { hash } = await context.params;
  if (!isTransactionHash(hash)) {
    return Response.json({ status: "error", message: "Enter a 64-character hexadecimal transaction hash." }, { status: 400 });
  }

  const apiKey = demeterPreprodApiKey();
  if (!apiKey) {
    return Response.json({ status: "error", message: "Preprod lookup needs a Demeter API key on the server." }, { status: 503 });
  }

  try {
    return Response.json(await lookupPreprodTransaction(hash, apiKey));
  } catch {
    return Response.json({ status: "error", message: "Demeter is unavailable. Try again." }, { status: 502 });
  }
}
