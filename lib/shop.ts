// Which shop a piece of code works for. Every shop keeps its data in its own Postgres schema
// (shop 1, the original shop, in "public"; shop N in "shop_N"), so the queries themselves never
// mention the shop: lib/db.ts points each query at the current shop's schema.
//
// The current shop is, in order: one set with withShop() (public report links, logins, the
// platform page looking at another shop), the x-bb-shop header proxy.ts sets from the session
// cookie, or shop 1 (local dev, scripts).
import { AsyncLocalStorage } from "node:async_hooks";
import { SHOP_HEADER } from "./user-header";

const store = new AsyncLocalStorage<number>();

export function withShop<T>(shop: number, fn: () => Promise<T>): Promise<T> {
  return store.run(validShop(shop), fn);
}

export function validShop(n: unknown): number {
  const id = Number(n);
  if (!Number.isInteger(id) || id < 1 || id > 1e9) throw new Error("bad shop id");
  return id;
}

export async function currentShop(): Promise<number> {
  const s = store.getStore();
  if (s) return s;
  try {
    const { headers } = await import("next/headers");
    const h = (await headers()).get(SHOP_HEADER);
    if (h && /^\d+$/.test(h)) return Number(h);
  } catch {
    // Outside a request.
  }
  return 1;
}

/** The Postgres schema holding a shop's tables. */
export const schemaOf = (shop: number) => (shop === 1 ? "public" : `shop_${validShop(shop)}`);
