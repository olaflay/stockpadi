import { db, SESSION_SINGLETON_ID } from "@/lib/db";

const LEGACY_TEST_USER_ID = "00000000-0000-0000-0000-000000000001";
const LEGACY_CLEAN_STORAGE_KEY = "stockpadi.legacy-test-user-cleaned-v1";
const isTestEnv = typeof process !== "undefined" && process.env.NODE_ENV === "test";

/** Removes the old development bypass account from devices that used it. */
export async function removeLegacyTestUser(): Promise<void> {
  if (!isTestEnv && typeof window !== "undefined") {
    try {
      if (window.localStorage.getItem(LEGACY_CLEAN_STORAGE_KEY) === "1") return;
    } catch {
      // Storage may be unavailable; fall back to read-before-delete check.
    }
  }

  const [existingLegacyUser, session] = await Promise.all([
    db.localUsers.get(LEGACY_TEST_USER_ID),
    db.session.get(SESSION_SINGLETON_ID),
  ]);

  if (existingLegacyUser) {
    await db.localUsers.delete(LEGACY_TEST_USER_ID);
  }
  if (session?.userId === LEGACY_TEST_USER_ID) {
    await db.session.delete(SESSION_SINGLETON_ID);
  }

  if (!isTestEnv && typeof window !== "undefined") {
    try {
      window.localStorage.setItem(LEGACY_CLEAN_STORAGE_KEY, "1");
    } catch {
      // Ignore storage quota errors.
    }
  }
}
