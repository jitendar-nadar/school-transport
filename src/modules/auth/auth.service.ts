import { z } from "zod";
import {
  hashPassword,
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyPassword,
  verifyRefreshToken,
} from "@/lib/auth/tokens";
import { AppError } from "@/lib/errors/app-error";
import { School } from "@/models/school";
import { User } from "@/models/user";
import type { AuthUser, Role } from "@/types/domain";
import { ROLES } from "@/types/domain";
import { passwordSchema } from "@/lib/validation/common";
import { serialize } from "@/utils/serialize";

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().trim().min(1).max(80),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(10).optional(),
});

function publicUser(user: {
  _id: unknown;
  schoolId?: unknown;
  companyId?: unknown;
  fleetId?: unknown;
  agencyId?: unknown;
  employeeId?: unknown;
  name: string;
  email: string;
  phone: string;
  role: string;
  status: string;
}): AuthUser {
  return {
    id: String(user._id),
    schoolId: user.schoolId ? String(user.schoolId) : null,
    companyId: user.companyId ? String(user.companyId) : null,
    fleetId: user.fleetId ? String(user.fleetId) : null,
    agencyId: user.agencyId ? String(user.agencyId) : null,
    employeeId: user.employeeId ? String(user.employeeId) : null,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role as Role,
    status: user.status as AuthUser["status"],
  };
}

async function assertCanSignIn(user: { role: string; schoolId?: unknown; companyId?: unknown; fleetId?: unknown; agencyId?: unknown; status: string }) {
  if (user.status !== "ACTIVE") {
    throw new AppError(403, "ACCOUNT_DISABLED", "This account is disabled.");
  }
  if (user.role === ROLES.PLATFORM_ADMIN) return;
  if (user.role === ROLES.COMPANY_ADMIN || user.role === ROLES.COMPANY_HR || user.role === ROLES.EMPLOYEE) {
    const { Company } = await import("@/models/company");
    const company = await Company.findById(user.companyId).select("status").lean();
    if (!company) throw new AppError(403, "COMPANY_MISSING", "This company no longer exists.");
    if (company.status === "SUSPENDED") throw new AppError(403, "COMPANY_SUSPENDED", "This company is suspended.");
    return;
  }
  if (user.role === ROLES.FLEET_ADMIN) {
    const { FleetAccount } = await import("@/models/carrier");
    const fleet = await FleetAccount.findById(user.fleetId).select("status").lean();
    if (!fleet) throw new AppError(403, "FLEET_MISSING", "This fleet no longer exists.");
    if (fleet.status === "SUSPENDED") throw new AppError(403, "FLEET_SUSPENDED", "This fleet is suspended.");
    return;
  }
  if (user.role === ROLES.AGENCY_ADMIN) {
    const { TransportAgency } = await import("@/models/agency");
    const agency = await TransportAgency.findById(user.agencyId).select("status").lean();
    if (!agency) throw new AppError(403, "AGENCY_MISSING", "This transport agency no longer exists.");
    if (agency.status === "SUSPENDED") throw new AppError(403, "AGENCY_SUSPENDED", "This transport agency is suspended.");
    return;
  }
  if (!user.schoolId) return;
  const school = await School.findById(user.schoolId).select("status").lean();
  if (!school) throw new AppError(403, "SCHOOL_MISSING", "This school no longer exists.");
  if (school.status === "SUSPENDED") {
    throw new AppError(403, "SCHOOL_SUSPENDED", "This school is suspended.");
  }
}

export async function login(input: z.infer<typeof loginSchema>, userAgent: string) {
  const user = await User.findOne({ email: input.email.toLowerCase() });
  if (!user) {
    throw new AppError(401, "UNAUTHORIZED", "Email or password is incorrect.");
  }
  const matches = await verifyPassword(input.password, user.passwordHash);
  if (!matches) {
    throw new AppError(401, "UNAUTHORIZED", "Email or password is incorrect.");
  }
  await assertCanSignIn(user);
  const authUser = publicUser(user);
  const access = signAccessToken(authUser);
  const refresh = signRefreshToken(authUser);
  const expiresAt = new Date(Date.now() + refresh.expiresIn * 1000);
  const sessions = (user.refreshTokenSessions || [])
    .filter((session: { expiresAt: Date }) => new Date(session.expiresAt).getTime() > Date.now())
    .slice(-4);
  sessions.push({
    tokenHash: hashToken(refresh.token),
    expiresAt,
    createdAt: new Date(),
    userAgent: userAgent.slice(0, 200),
  });
  user.refreshTokenSessions = sessions;
  await user.save();
  return {
    accessToken: access.token,
    refreshToken: refresh.token,
    expiresIn: access.expiresIn,
    user: authUser,
  };
}

export async function rotateRefreshToken(refreshToken: string, userAgent: string) {
  const payload = verifyRefreshToken(refreshToken);
  const user = await User.findById(payload.sub);
  if (!user || user.status !== "ACTIVE") {
    throw new AppError(401, "UNAUTHORIZED", "Refresh token is no longer valid.");
  }
  const tokenHash = hashToken(refreshToken);
  const sessions = user.refreshTokenSessions || [];
  const match = sessions.find((session: { tokenHash: string }) => session.tokenHash === tokenHash);
  if (!match) {
    user.refreshTokenSessions = [];
    await user.save();
    throw new AppError(401, "REFRESH_REUSE", "Refresh token was already used. Sign in again.");
  }
  await assertCanSignIn(user);
  const authUser = publicUser(user);
  const access = signAccessToken(authUser);
  const refresh = signRefreshToken(authUser);
  const remaining = sessions.filter((session: { tokenHash: string }) => session.tokenHash !== tokenHash);
  remaining.push({
    tokenHash: hashToken(refresh.token),
    expiresAt: new Date(Date.now() + refresh.expiresIn * 1000),
    createdAt: new Date(),
    userAgent: userAgent.slice(0, 200),
  });
  user.refreshTokenSessions = remaining.slice(-5);
  await user.save();
  return {
    accessToken: access.token,
    refreshToken: refresh.token,
    expiresIn: access.expiresIn,
    user: authUser,
  };
}

export async function logout(userId: string, refreshToken?: string) {
  const user = await User.findById(userId);
  if (!user) return;
  if (!refreshToken) {
    user.refreshTokenSessions = [];
  } else {
    const tokenHash = hashToken(refreshToken);
    user.refreshTokenSessions = (user.refreshTokenSessions || []).filter(
      (session: { tokenHash: string }) => session.tokenHash !== tokenHash,
    );
  }
  await user.save();
}

export async function currentProfile(user: AuthUser) {
  const school = user.schoolId
    ? serialize(await School.findById(user.schoolId).select("name schoolCode status settings subscription").lean())
    : null;
  return { user, school };
}

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters.").max(120).optional(),
  phone: z.string().trim().min(8, "Phone must be at least 8 digits.").max(20).optional(),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().trim().min(1, "Enter your current password.").max(80),
    newPassword: passwordSchema,
    confirmPassword: z.string().trim().min(1, "Confirm the new password.").max(80),
  })
  .superRefine((value, ctx) => {
    if (value.newPassword !== value.confirmPassword) {
      ctx.addIssue({ code: "custom", message: "New password and confirmation do not match.", path: ["confirmPassword"] });
    }
    if (value.currentPassword === value.newPassword) {
      ctx.addIssue({ code: "custom", message: "Choose a new password that is different from the current one.", path: ["newPassword"] });
    }
  });

export async function updateOwnProfile(user: AuthUser, input: z.infer<typeof updateProfileSchema>) {
  const account = await User.findById(user.id);
  if (!account || account.status !== "ACTIVE") throw new AppError(401, "UNAUTHORIZED", "Account is not active.");
  if (input.name !== undefined) account.name = input.name;
  if (input.phone !== undefined) account.phone = input.phone;
  await account.save();
  return { user: publicUser(account) };
}

export async function changeOwnPassword(user: AuthUser, input: z.infer<typeof changePasswordSchema>) {
  const account = await User.findById(user.id);
  if (!account || account.status !== "ACTIVE") throw new AppError(401, "UNAUTHORIZED", "Account is not active.");
  const matches = await verifyPassword(input.currentPassword, account.passwordHash);
  if (!matches) {
    throw new AppError(400, "VALIDATION_ERROR", "Current password is incorrect.", {
      fieldErrors: { currentPassword: ["Current password is incorrect."] },
    });
  }
  account.passwordHash = await hashPassword(input.newPassword);
  account.refreshTokenSessions = [];
  await account.save();
  return { changed: true };
}

export { hashPassword, passwordSchema };
