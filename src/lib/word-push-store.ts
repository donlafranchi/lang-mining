import { explainWordPushError } from "./db-errors";
import { notifyUser } from "./push";
import { UserFacingError } from "./sessions";
import { db } from "./supabase";
import type { PushCard, WordPushDeps } from "./word-push";

/** A word that arrives hours late is noise, so the push service drops it after an hour. */
const WORD_TTL_SECONDS = 60 * 60;

function fail(action: string, message: string): never {
  const explained = explainWordPushError(message);
  if (explained) throw new UserFacingError(explained, 503);
  throw new Error(`${action}: ${message}`);
}

/** Turns word notifications on (with the phone's time zone) or off (null) for one person. */
export async function setWordPush(userId: string, timeZone: string | null): Promise<void> {
  const { error } = await db().from("app_users").update({ word_push_tz: timeZone }).eq("id", userId);
  if (error) fail("Could not save the word notifications", error.message);
}

/** Whether they are on. Off when the migration has not been run, so Settings still opens. */
export async function wordPushOn(userId: string): Promise<boolean> {
  const { data, error } = await db().from("app_users").select("word_push_tz").eq("id", userId).maybeSingle();
  return !error && !!data?.word_push_tz;
}

export function supabaseWordPush(): WordPushDeps {
  return {
    async users() {
      const { data, error } = await db().from("app_users").select("id, word_push_tz, word_push_at").not("word_push_tz", "is", null);
      if (error) fail("Could not list word notifications", error.message);
      if (!data || data.length === 0) return [];
      const { data: subs, error: subsError } = await db().from("push_subscriptions").select("user_id").in("user_id", data.map((u) => u.id));
      if (subsError) fail("Could not list phones", subsError.message);
      const withPhone = new Set((subs ?? []).map((s) => s.user_id));
      return data.filter((u) => withPhone.has(u.id)).map((u) => ({ id: u.id, timeZone: u.word_push_tz, lastAt: u.word_push_at }));
    },

    async claim(userId, slot, now) {
      const { data, error } = await db()
        .from("app_users")
        .update({ word_push_at: now.toISOString() })
        .eq("id", userId)
        .or(`word_push_at.is.null,word_push_at.lt.${slot.toISOString()}`)
        .select("id");
      if (error) fail("Could not take the slot", error.message);
      return (data?.length ?? 0) > 0;
    },

    async cards(userId) {
      const { data, error } = await db()
        .from("deck_items")
        .select("id, language, payload, reps, next_review_at, last_pushed_at")
        .eq("user_id", userId)
        .order("last_pushed_at", { ascending: true, nullsFirst: true })
        .limit(1000);
      if (error) fail("Could not load the words", error.message);
      return (data ?? []) as PushCard[];
    },

    send: (userId, payload) => notifyUser(userId, payload, WORD_TTL_SECONDS),

    async markSent(userId, cardId, now) {
      const { error } = await db().from("deck_items").update({ last_pushed_at: now.toISOString() }).eq("id", cardId).eq("user_id", userId);
      if (error) fail("Could not mark the word", error.message);
    },
  };
}
