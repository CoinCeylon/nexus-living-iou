import { BlockfrostProvider } from "@meshsdk/core";

export const dynamic = "force-dynamic";

export async function GET() {
  const projectId = process.env.BLOCKFROST_PREPROD_PROJECT_ID?.trim();
  if (!projectId) {
    return Response.json({ status: "error", message: "Protocol parameters need a server-side Blockfrost project ID." }, { status: 503 });
  }

  try {
    return Response.json(await new BlockfrostProvider(projectId).fetchProtocolParameters());
  } catch {
    return Response.json({ status: "error", message: "Blockfrost is unavailable. Try again." }, { status: 502 });
  }
}
