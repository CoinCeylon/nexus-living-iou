import { demeterMeshProvider, demeterPreprodApiKey } from "../../../lib/demeter";

export const dynamic = "force-dynamic";

export async function GET() {
  const apiKey = demeterPreprodApiKey();
  if (!apiKey) {
    return Response.json({ status: "error", message: "Protocol parameters need a Demeter API key on the server." }, { status: 503 });
  }

  try {
    return Response.json(await demeterMeshProvider(apiKey).fetchProtocolParameters());
  } catch {
    return Response.json({ status: "error", message: "Demeter is unavailable. Try again." }, { status: 502 });
  }
}
