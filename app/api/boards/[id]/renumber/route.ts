import { handle, idParam } from "@/lib/api";
import { renumberPrizes } from "@/lib/data";

// New winning numbers for many prizes at once: POST { numbers: { [prizeId]: number } }.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { numbers } = await req.json();
    await renumberPrizes(await idParam(params), numbers || {});
    return { ok: true };
  });
}
