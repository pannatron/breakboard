// Turn account errors into the app's usual error answers.
import { AppError } from "./data";
import { UserError } from "./users";

export async function userCall<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof UserError) throw new AppError(e.message, e.status);
    throw e;
  }
}
