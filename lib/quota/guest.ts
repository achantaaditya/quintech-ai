import { randomUUID } from "node:crypto";

export const GUEST_COOKIE_NAME = "quintech_guest_id";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const GUEST_BURST_MAX = 5;
const GUEST_BURST_WINDOW_MS = 60_000;

export interface GuestChatConfig {
  enabled: boolean;
  isProduction: boolean;
  blockedByProductionSafety: boolean;
  maxMessagesPerDay: number;
  maxMessageChars: number;
  maxTokens: number;
  burstMaxRequests: number;
  burstWindowMs: number;
}

export interface GuestQuotaStatus {
  dailyLimit: number;
  dailyUsed: number;
  dailyRemaining: number;
  maxMessageChars: number;
  maxTokens: number;
}

interface BurstEntry {
  count: number;
  resetAt: number;
}

interface GlobalGuestStores {
  __quintechGuestDailyStore?: Map<string, number>;
  __quintechGuestBurstStore?: Map<string, BurstEntry>;
  __quintechGuestWarningLogged?: string;
}

const g = globalThis as unknown as GlobalGuestStores;

function getDailyStore(): Map<string, number> {
  if (!g.__quintechGuestDailyStore) {
    g.__quintechGuestDailyStore = new Map<string, number>();
  }
  return g.__quintechGuestDailyStore;
}

function getBurstStore(): Map<string, BurstEntry> {
  if (!g.__quintechGuestBurstStore) {
    g.__quintechGuestBurstStore = new Map<string, BurstEntry>();
  }
  return g.__quintechGuestBurstStore;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : fallback;
}

function currentUtcDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Evaluates Guest Chat Test Mode configuration strictly server-side.
 * Disabled by default; in production requires BOTH ENABLE_GUEST_CHAT=true
 * and ALLOW_GUEST_CHAT_IN_PRODUCTION=true.
 */
export function getGuestChatConfig(): GuestChatConfig {
  const flagEnabled = process.env.ENABLE_GUEST_CHAT === "true";
  const allowInProd = process.env.ALLOW_GUEST_CHAT_IN_PRODUCTION === "true";
  const isProduction =
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL_ENV === "production";

  const enabled = flagEnabled && (!isProduction || allowInProd);
  const blockedByProductionSafety = flagEnabled && isProduction && !allowInProd;

  if (flagEnabled || allowInProd) {
    const sig = `${flagEnabled}:${allowInProd}:${isProduction}`;
    if (g.__quintechGuestWarningLogged !== sig) {
      g.__quintechGuestWarningLogged = sig;
      if (blockedByProductionSafety) {
        console.warn(
          "[QUINTECH SECURITY] ENABLE_GUEST_CHAT=true detected in production without ALLOW_GUEST_CHAT_IN_PRODUCTION=true. Guest mode remains DISABLED."
        );
      } else if (enabled && isProduction) {
        console.warn(
          "[QUINTECH SECURITY] WARNING: Guest Chat Mode is ENABLED in production via ALLOW_GUEST_CHAT_IN_PRODUCTION=true. Unauthenticated visitors can consume NVIDIA API credits."
        );
      } else if (enabled) {
        console.warn(
          "[QUINTECH DEV] Guest Chat Test Mode is ENABLED (ENABLE_GUEST_CHAT=true). Do not leave enabled in production unless intentional."
        );
      } else if (allowInProd && !flagEnabled) {
        console.warn(
          "[QUINTECH SECURITY] ALLOW_GUEST_CHAT_IN_PRODUCTION=true is set while ENABLE_GUEST_CHAT is disabled."
        );
      }
    }
  }

  return {
    enabled,
    isProduction,
    blockedByProductionSafety,
    maxMessagesPerDay: parsePositiveInt(
      process.env.GUEST_CHAT_MAX_MESSAGES_PER_DAY,
      10
    ),
    maxMessageChars: parsePositiveInt(
      process.env.GUEST_CHAT_MAX_MESSAGE_CHARS,
      2000
    ),
    maxTokens: parsePositiveInt(process.env.GUEST_CHAT_MAX_TOKENS, 1024),
    burstMaxRequests: GUEST_BURST_MAX,
    burstWindowMs: GUEST_BURST_WINDOW_MS,
  };
}

export function isGuestChatEnabled(): boolean {
  return getGuestChatConfig().enabled;
}

export function normalizeGuestId(candidate: string | undefined | null): {
  guestId: string;
  isNew: boolean;
} {
  if (candidate && UUID_REGEX.test(candidate)) {
    return { guestId: candidate, isNew: false };
  }
  return { guestId: randomUUID(), isNew: true };
}

export function buildGuestCookieOptions() {
  const isProd =
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL_ENV === "production";
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: isProd,
    maxAge: 60 * 60 * 24 * 30,
  };
}

function pruneStores(todayKey: string, now: number) {
  const daily = getDailyStore();
  if (daily.size > 500) {
    for (const k of daily.keys()) {
      if (!k.startsWith(`${todayKey}:`)) daily.delete(k);
    }
  }
  const burst = getBurstStore();
  if (burst.size > 500) {
    for (const [k, v] of burst.entries()) {
      if (v.resetAt <= now) burst.delete(k);
    }
  }
}

export function getGuestQuotaStatus(
  guestId: string,
  clientIp: string
): GuestQuotaStatus {
  const cfg = getGuestChatConfig();
  const todayKey = currentUtcDateKey();
  const daily = getDailyStore();

  const guestUsed = daily.get(`${todayKey}:guest:${guestId}`) ?? 0;
  const ipUsed = daily.get(`${todayKey}:ip:${clientIp}`) ?? 0;
  const dailyUsed = Math.max(guestUsed, ipUsed);

  return {
    dailyLimit: cfg.maxMessagesPerDay,
    dailyUsed,
    dailyRemaining: Math.max(0, cfg.maxMessagesPerDay - dailyUsed),
    maxMessageChars: cfg.maxMessageChars,
    maxTokens: cfg.maxTokens,
  };
}

export function reserveGuestChatSlot(
  guestId: string,
  clientIp: string
):
  | {
      allowed: true;
      quota: GuestQuotaStatus;
      release: () => void;
    }
  | {
      allowed: false;
      reason: "burst" | "daily_limit";
      message: string;
      retryAfterSeconds: number;
      quota: GuestQuotaStatus;
    } {
  const cfg = getGuestChatConfig();
  const now = Date.now();
  const todayKey = currentUtcDateKey();
  pruneStores(todayKey, now);

  const burst = getBurstStore();
  const burstKeys = [`guest:${guestId}`, `ip:${clientIp}`];

  for (const key of burstKeys) {
    const entry = burst.get(key);
    if (entry && entry.resetAt > now && entry.count >= cfg.burstMaxRequests) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((entry.resetAt - now) / 1000)
      );
      return {
        allowed: false,
        reason: "burst",
        message: `Guest burst rate limit reached (max ${cfg.burstMaxRequests} messages/minute). Please wait ${retryAfterSeconds}s or sign in for higher limits.`,
        retryAfterSeconds,
        quota: getGuestQuotaStatus(guestId, clientIp),
      };
    }
  }

  const daily = getDailyStore();
  const guestDailyKey = `${todayKey}:guest:${guestId}`;
  const ipDailyKey = `${todayKey}:ip:${clientIp}`;
  const guestUsed = daily.get(guestDailyKey) ?? 0;
  const ipUsed = daily.get(ipDailyKey) ?? 0;
  const used = Math.max(guestUsed, ipUsed);

  if (used >= cfg.maxMessagesPerDay) {
    return {
      allowed: false,
      reason: "daily_limit",
      message: `Guest daily limit reached (${cfg.maxMessagesPerDay}/${cfg.maxMessagesPerDay} messages today). Sign in for history, studios, and higher limits.`,
      retryAfterSeconds: 3600,
      quota: {
        dailyLimit: cfg.maxMessagesPerDay,
        dailyUsed: used,
        dailyRemaining: 0,
        maxMessageChars: cfg.maxMessageChars,
        maxTokens: cfg.maxTokens,
      },
    };
  }

  // Increment burst counters
  for (const key of burstKeys) {
    const entry = burst.get(key);
    if (!entry || entry.resetAt <= now) {
      burst.set(key, { count: 1, resetAt: now + cfg.burstWindowMs });
    } else {
      entry.count += 1;
    }
  }

  // Reserve daily counters
  daily.set(guestDailyKey, guestUsed + 1);
  daily.set(ipDailyKey, ipUsed + 1);

  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    const gVal = daily.get(guestDailyKey) ?? 0;
    const iVal = daily.get(ipDailyKey) ?? 0;
    if (gVal > 0) daily.set(guestDailyKey, gVal - 1);
    if (iVal > 0) daily.set(ipDailyKey, iVal - 1);
  };

  const nextUsed = used + 1;
  return {
    allowed: true,
    quota: {
      dailyLimit: cfg.maxMessagesPerDay,
      dailyUsed: nextUsed,
      dailyRemaining: Math.max(0, cfg.maxMessagesPerDay - nextUsed),
      maxMessageChars: cfg.maxMessageChars,
      maxTokens: cfg.maxTokens,
    },
    release,
  };
}
