import { GeneratedCampaign, SocialConnection } from "./types";

const CAMPAIGN_KEY = "publish_campaign";
const AUTH_KEY = "publish_auth";
const CONNECTIONS_KEY = "publish_connections";
const USER_ID_KEY = "publish_user_id";
const PENDING_RESUME_KEY = "publish_pending_resume";
const SIGNUP_EMAIL_HINT_KEY = "publish_signup_email_hint";

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const prefix = `${encodeURIComponent(name)}=`;
  const value = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  if (!value) return null;
  const raw = value.slice(prefix.length);
  return decodeURIComponent(raw);
}

function getCookieBackedUserId(): string | null {
  return readCookie("AccountId") ?? readCookie("UserId");
}

function safeParse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function loadCampaign(): GeneratedCampaign | null {
  if (typeof window === "undefined") return null;
  return safeParse<GeneratedCampaign>(window.localStorage.getItem(CAMPAIGN_KEY));
}

export function saveCampaign(campaign: GeneratedCampaign | null) {
  if (typeof window === "undefined") return;
  if (!campaign) {
    window.localStorage.removeItem(CAMPAIGN_KEY);
    return;
  }
  window.localStorage.setItem(CAMPAIGN_KEY, JSON.stringify(campaign));
}

export function loadAuth(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(getCookieBackedUserId());
}

export function saveAuth(isAuthed: boolean) {
  if (typeof window === "undefined") return;
  if (isAuthed) window.localStorage.setItem(AUTH_KEY, "1");
  else window.localStorage.removeItem(AUTH_KEY);
}

export function clearAuthState() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(AUTH_KEY);
  window.localStorage.removeItem(USER_ID_KEY);
  window.localStorage.removeItem(PENDING_RESUME_KEY);
}

export function getPublishUserId(): string | null {
  if (typeof window === "undefined") return null;
  const cookieBacked = getCookieBackedUserId();
  if (cookieBacked) {
    window.localStorage.setItem(USER_ID_KEY, cookieBacked);
    return cookieBacked;
  }
  const existing = window.localStorage.getItem(USER_ID_KEY);
  if (existing) return existing;
  const created = `publish_${Math.random().toString(36).slice(2, 12)}`;
  window.localStorage.setItem(USER_ID_KEY, created);
  return created;
}

const PENDING_RESUME_TTL_MS = 15 * 60 * 1000;

/** Remember the action the user was attempting when they were sent to sign in. */
export function savePendingResume<T>(action: T) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(PENDING_RESUME_KEY, JSON.stringify({ action, savedAt: Date.now() }));
}

/**
 * Read and clear the pending action in one step, so only one tab or effect resumes it.
 * Actions older than the TTL are dropped: a sign-in that was never finished should not fire later.
 */
export function takePendingResume<T>(): T | null {
  if (typeof window === "undefined") return null;
  const stored = safeParse<{ action: T; savedAt: number }>(window.localStorage.getItem(PENDING_RESUME_KEY));
  window.localStorage.removeItem(PENDING_RESUME_KEY);
  if (!stored || Date.now() - stored.savedAt > PENDING_RESUME_TTL_MS) return null;
  return stored.action;
}

export function clearPendingResume() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(PENDING_RESUME_KEY);
}

/** Email used at checkout, so the sign-up step can tell the user which address to use. */
export function saveSignUpEmailHint(email: string | null) {
  if (typeof window === "undefined") return;
  if (!email) window.localStorage.removeItem(SIGNUP_EMAIL_HINT_KEY);
  else window.localStorage.setItem(SIGNUP_EMAIL_HINT_KEY, email);
}

export function loadSignUpEmailHint(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(SIGNUP_EMAIL_HINT_KEY);
}

export function loadConnections(): SocialConnection[] | null {
  if (typeof window === "undefined") return null;
  return safeParse<SocialConnection[]>(window.localStorage.getItem(CONNECTIONS_KEY));
}

export function saveConnections(connections: SocialConnection[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(CONNECTIONS_KEY, JSON.stringify(connections));
}
