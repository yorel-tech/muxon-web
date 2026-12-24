// No 'use client' here is fine; we guard access to window.
// If you prefer, you can add 'use client' at the top to force client-only.

import { UserManager, WebStorageStateStore, Log } from "oidc-client-ts";

let _manager: UserManager | null = null;

/** Filled after fetchOidcConfigIfNeeded() when client bundle has no NEXT_PUBLIC_* (common in dev / Turbopack). */
type OidcEnv = {
  authority: string;
  client_id: string;
  redirect_uri: string;
  post_logout_redirect_uri: string;
  scope: string;
};

let _runtimeEnv: OidcEnv | null = null;

/** Shown when required NEXT_PUBLIC_OIDC_* vars are missing or empty (restart dev server after editing .env.local). */
export const OIDC_NOT_CONFIGURED_MESSAGE =
  "OIDC is not configured. Copy web/.env.example to .env.local and set NEXT_PUBLIC_OIDC_AUTHORITY, NEXT_PUBLIC_OIDC_CLIENT_ID, NEXT_PUBLIC_OIDC_REDIRECT_URI, and NEXT_PUBLIC_OIDC_POST_LOGOUT_REDIRECT_URI, then restart the dev server. If you already set these in .env.local, restart the dev server—Next.js only picks up changes to NEXT_PUBLIC_* when the dev server starts.";

function readOidcEnvFromProcess(): OidcEnv {
  return {
    authority: (process.env.NEXT_PUBLIC_OIDC_AUTHORITY || "").trim(),
    client_id: (process.env.NEXT_PUBLIC_OIDC_CLIENT_ID || "").trim(),
    redirect_uri: (process.env.NEXT_PUBLIC_OIDC_REDIRECT_URI || "").trim(),
    post_logout_redirect_uri: (process.env.NEXT_PUBLIC_OIDC_POST_LOGOUT_REDIRECT_URI || "").trim(),
    scope: (process.env.NEXT_PUBLIC_OIDC_SCOPE || "openid profile email").trim(),
  };
}

function readOidcEnv(): OidcEnv {
  if (_runtimeEnv) return _runtimeEnv;
  return readOidcEnvFromProcess();
}

/**
 * Loads OIDC settings from the Next server (reads .env.local at runtime). Call before getUserManager when
 * NEXT_PUBLIC_* is missing in the browser bundle.
 */
export async function fetchOidcConfigIfNeeded(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (_runtimeEnv) return isOidcConfigured();
  const fromProcess = readOidcEnvFromProcess();
  if (
    fromProcess.authority &&
    fromProcess.client_id &&
    fromProcess.redirect_uri &&
    fromProcess.post_logout_redirect_uri
  ) {
    return true;
  }
  try {
    const res = await fetch("/api/oidc-config", { cache: "no-store" });
    if (!res.ok) return false;
    const j = (await res.json()) as {
      authority?: string;
      clientId?: string;
      redirectUri?: string;
      postLogoutRedirectUri?: string;
      scope?: string;
    };
    _runtimeEnv = {
      authority: (j.authority || "").trim(),
      client_id: (j.clientId || "").trim(),
      redirect_uri: (j.redirectUri || "").trim(),
      post_logout_redirect_uri: (j.postLogoutRedirectUri || "").trim(),
      scope: (j.scope || "openid profile email").trim(),
    };
    _manager = null;
    return isOidcConfigured();
  } catch {
    return false;
  }
}

/** True when all required public OIDC env vars are set (inlined at build time in Next.js). */
export function isOidcConfigured(): boolean {
  const e = readOidcEnv();
  return Boolean(e.authority && e.client_id && e.redirect_uri && e.post_logout_redirect_uri);
}

export function getUserManager(): UserManager | null {
  // Only construct in the browser
  if (typeof window === "undefined") return null;

  if (!isOidcConfigured()) return null;

  if (_manager) return _manager;

  Log.setLogger(console);
  Log.setLevel(Log.INFO);

  const { authority, client_id, redirect_uri, post_logout_redirect_uri, scope } = readOidcEnv();

  _manager = new UserManager({
    authority,
    client_id,
    redirect_uri,
    post_logout_redirect_uri,
    response_type: "code",
    scope,
    // localStorage (not sessionStorage) so OIDC user/session is shared across tabs on the same origin.
    userStore: new WebStorageStateStore({ store: window.localStorage }),
  });

  return _manager;
}

let _renewal: Promise<unknown> | null = null;

/**
 * Access token of the stored session, or null without one. The token is normally renewed in the
 * background; if it expired first, e.g. while the computer slept, it is renewed here.
 */
export async function getAccessToken(): Promise<string | null> {
  await fetchOidcConfigIfNeeded();
  const manager = getUserManager();
  if (!manager) return null;

  try {
    let user = await manager.getUser();
    if (user?.expired && user.refresh_token) {
      // Requests made at the same time share one renewal.
      _renewal ??= manager.signinSilent().finally(() => (_renewal = null));
      try {
        await _renewal;
      } catch (error) {
        // The API rejects the expired token, which ends the session.
        console.warn("Could not renew the access token:", error);
      }
      user = await manager.getUser();
    }
    return user?.access_token || null;
  } catch (error) {
    console.error("Error getting access token:", error);
    return null;
  }
}

/**
 * Clear the current user session
 * Removes the user from storage and clears the session
 */
export async function clearUserSession(): Promise<void> {
  const manager = getUserManager();
  if (manager) {
    try {
      await manager.removeUser();
    } catch (error) {
      console.error("Error clearing user session:", error);
    }
  }
}

/** Set while this tab signs out through the identity provider, so nothing replaces that navigation. */
let _isSigningOut = false;

/** Sign out of Muxon and of the identity provider. */
export async function signOut(): Promise<void> {
  await fetchOidcConfigIfNeeded();
  _isSigningOut = true;
  // The browser may keep this page and show it again on Back.
  window.addEventListener("pagehide", () => (_isSigningOut = false), { once: true });
  try {
    await getUserManager()?.signoutRedirect();
  } catch (error) {
    _isSigningOut = false;
    throw error;
  }
}

/** Forget the stored session, which the API no longer accepts, and go to the sign-in page. */
export async function endExpiredSession(): Promise<void> {
  await clearUserSession();
  goToSignIn();
}

/**
 * Go to the sign-in page if this browser holds no session, e.g. because another tab ended it.
 * Stays on the page when the session cannot be read, such as when the OIDC settings fail to load.
 */
export async function leaveIfSignedOut(): Promise<void> {
  await fetchOidcConfigIfNeeded();
  const manager = getUserManager();
  if (!manager) return;
  try {
    if ((await manager.getUser()) === null) goToSignIn();
  } catch (error) {
    console.error("Error reading user session:", error);
  }
}

function goToSignIn(): void {
  if (_isSigningOut) return;
  // Replace, so that Back does not return to a page that needs a session.
  window.location.replace("/");
}
