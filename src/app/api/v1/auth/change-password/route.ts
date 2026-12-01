import { apiHandler, readJson } from "@/lib/api/handler";
import { ok } from "@/lib/api/http";
import { changeOwnPassword, changePasswordSchema } from "@/modules/auth/auth.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = apiHandler(async ({ req, user }) => {
  return ok(await changeOwnPassword(user, await readJson(req, changePasswordSchema)));
});
