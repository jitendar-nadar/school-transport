import { apiHandler, readJson } from "@/lib/api/handler";
import { ok } from "@/lib/api/http";
import { currentProfile, updateOwnProfile, updateProfileSchema } from "@/modules/auth/auth.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = apiHandler(async ({ user }) => ok(await currentProfile(user)));

export const PATCH = apiHandler(async ({ req, user }) => {
  return ok(await updateOwnProfile(user, await readJson(req, updateProfileSchema)));
});
