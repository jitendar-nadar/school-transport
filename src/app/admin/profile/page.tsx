"use client";

import { FormEvent, useEffect, useState } from "react";
import { EMPTY_FIELD_ERRORS } from "@/components/admin/form-error-context";
import { failureOf, passwordHint, passwordPattern, ValidatedForm } from "@/components/admin/validated-form";
import { Field, Notice, PageHeader, Panel, PrimaryButton, controlClass } from "@/components/admin/ui";
import { useScope } from "@/components/admin/shell";
import { api } from "@/lib/admin/api";

type ProfileUser = {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  status: string;
};

export default function ProfilePage() {
  const { user: sessionUser } = useScope();
  const [profile, setProfile] = useState<ProfileUser | null>(null);
  const [message, setMessage] = useState("");
  const [tone, setTone] = useState<"ok" | "error">("ok");
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({});
  const [passwordErrors, setPasswordErrors] = useState<Record<string, string>>({});
  const [passwordKey, setPasswordKey] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    let ignore = false;
    api<{ user: ProfileUser }>("/api/v1/auth/me", { school: false })
      .then((result) => {
        if (ignore) return;
        setProfile(result.data.user);
        setError("");
      })
      .catch((caught: unknown) => {
        if (!ignore) setError(caught instanceof Error ? caught.message : "Could not load your profile.");
      });
    return () => {
      ignore = true;
    };
  }, []);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setMessage("");
    setProfileErrors({});
    try {
      const result = await api<{ user: ProfileUser }>("/api/v1/auth/me", {
        method: "PATCH",
        school: false,
        body: {
          name: form.get("name"),
          phone: form.get("phone"),
        },
      });
      setProfile(result.data.user);
      setTone("ok");
      setMessage("Profile saved.");
    } catch (caught) {
      const result = failureOf(caught, "Could not save your profile.");
      setProfileErrors(result.fields);
      setTone("error");
      setMessage(result.message);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setMessage("");
    setPasswordErrors({});
    try {
      await api("/api/v1/auth/change-password", {
        method: "POST",
        school: false,
        body: {
          currentPassword: form.get("currentPassword"),
          newPassword: form.get("newPassword"),
          confirmPassword: form.get("confirmPassword"),
        },
      });
      formElement.reset();
      setPasswordKey((value) => value + 1);
      setTone("ok");
      setMessage("Password changed. Other signed-in devices will need to sign in again.");
    } catch (caught) {
      const result = failureOf(caught, "Could not change your password.");
      setPasswordErrors(result.fields);
      setTone("error");
      setMessage(result.message);
    }
  }

  const user = profile || {
    id: sessionUser.id,
    name: sessionUser.name,
    email: sessionUser.email,
    phone: "",
    role: sessionUser.role,
    status: "ACTIVE",
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Profile"
        subtitle="Your account details and password. Change the password the admin gave you after your first sign-in."
      />
      {error ? <Notice>{error}</Notice> : null}
      {message ? <Notice tone={tone}>{message}</Notice> : null}

      <Panel>
        <p className="mb-3 text-sm text-slate-600">
          Signed in as <span className="font-medium text-slate-900">{user.email}</span>
          {" · "}
          {user.role.replaceAll("_", " ")}
        </p>
        <ValidatedForm
          key={`profile-${user.id}-${user.name}-${user.phone}`}
          className="grid gap-3 md:grid-cols-2"
          serverErrors={profileErrors}
          onInvalid={() => setMessage("")}
          onSubmit={(event) => void saveProfile(event)}
        >
          <Field label="Name">
            <input className={controlClass} name="name" minLength={2} maxLength={120} defaultValue={user.name} required />
          </Field>
          <Field label="Phone">
            <input className={controlClass} name="phone" minLength={8} maxLength={20} defaultValue={user.phone || ""} required />
          </Field>
          <Field label="Email">
            <input className={controlClass} value={user.email} disabled readOnly />
          </Field>
          <Field label="Role">
            <input className={controlClass} value={user.role.replaceAll("_", " ")} disabled readOnly />
          </Field>
          <div className="md:col-span-2">
            <PrimaryButton>Save profile</PrimaryButton>
          </div>
        </ValidatedForm>
      </Panel>

      <Panel>
        <h3 className="mb-3 text-sm font-semibold text-slate-900">Change password</h3>
        <ValidatedForm
          key={`password-${passwordKey}`}
          className="grid gap-3 md:grid-cols-2"
          serverErrors={Object.keys(passwordErrors).length ? passwordErrors : EMPTY_FIELD_ERRORS}
          onInvalid={() => setMessage("")}
          onSubmit={(event) => void changePassword(event)}
        >
          <Field label="Current password">
            <input className={controlClass} name="currentPassword" type="password" autoComplete="current-password" required />
          </Field>
          <div />
          <Field label="New password" name="newPassword">
            <input
              className={controlClass}
              name="newPassword"
              type="password"
              autoComplete="new-password"
              minLength={8}
              pattern={passwordPattern}
              title={passwordHint}
              required
            />
            <span className="mt-1 block text-xs font-normal text-slate-500">{passwordHint}</span>
          </Field>
          <Field label="Confirm new password">
            <input className={controlClass} name="confirmPassword" type="password" autoComplete="new-password" minLength={8} required />
          </Field>
          <div className="md:col-span-2">
            <PrimaryButton>Change password</PrimaryButton>
          </div>
        </ValidatedForm>
      </Panel>
    </div>
  );
}
