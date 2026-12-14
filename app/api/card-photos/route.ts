import { handle } from "@/lib/api";
import { addCardPhoto, searchCardPhotos } from "@/lib/data";

// The shop's card photo library: GET ?q= to search by name, POST {name, data} to add one.
export async function GET(req: Request) {
  return handle(async () => ({ photos: await searchCardPhotos(new URL(req.url).searchParams.get("q") || "") }));
}

export async function POST(req: Request) {
  return handle(async () => {
    const { name, data } = await req.json();
    return addCardPhoto(name, data);
  });
}
