// What each shop's plan allows. Shops sign up on Free; the platform owner moves them up on the
// "จัดการร้าน" page (payment comes later).
export type PlanId = "free" | "pro" | "unlimited";

export type Plan = {
  id: PlanId;
  name: string;
  /** Boards not closed yet (drafts and open ones). */
  boards: number;
  /** Staff accounts. */
  staff: number;
  /** Gemini features: reading card lists and photos, finding card pictures, the poster wizard. */
  ai: boolean;
};

export const PLANS: Record<PlanId, Plan> = {
  free: { id: "free", name: "Free", boards: 3, staff: 1, ai: false },
  pro: { id: "pro", name: "Pro", boards: 30, staff: 10, ai: true },
  unlimited: { id: "unlimited", name: "Unlimited", boards: Infinity, staff: Infinity, ai: true },
};

export const planOf = (id: string | null | undefined): Plan => PLANS[(id as PlanId) in PLANS ? (id as PlanId) : "free"];

/** API paths that use Gemini (they cost the platform money): locked unless the plan has ai. */
export const AI_PATHS = [/^\/api\/extract/, /^\/api\/card-db\/(pick-picture|check-clean|locate|poster-plan)/];
