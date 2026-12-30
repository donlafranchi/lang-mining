// Words from the study list as phone notifications: 10 a day, from 8:00 to 20:00 in the person's own time zone.
// A timer calls /api/cron/words every 10 minutes. The rules here say whether a word is owed and which one it is.

import type { DeckPayload } from "./deck-payload";
import type { Language } from "./languages";
import type { PushPayload } from "./push";

export const FIRST_MINUTE = 8 * 60;
export const SLOT_MINUTES = 80;
export const SLOTS_PER_DAY = 10;
/** A slot the timer missed by more than this is skipped, so late words never bunch up. */
export const GRACE_MINUTES = 30;
/** A word is not sent again within this time while there are others to send. */
export const REST_DAYS = 3;

export type PushCard = {
  id: string;
  language: Language;
  payload: DeckPayload;
  reps: number;
  next_review_at: string;
  last_pushed_at: string | null;
};

export type WordPushUser = { id: string; timeZone: string; lastAt: string | null };

export function isTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || !value || value.length > 100) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function localMinutes(now: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return get("hour") * 60 + get("minute");
}

/** The start of the slot a word is owed for right now, or null when none is. */
export function owedSlot(now: Date, timeZone: string, lastAt: string | null): Date | null {
  const since = localMinutes(now, timeZone) - FIRST_MINUTE;
  if (since < 0 || Math.floor(since / SLOT_MINUTES) >= SLOTS_PER_DAY) return null;
  const into = since % SLOT_MINUTES;
  if (into >= GRACE_MINUTES) return null;
  const start = new Date(Math.floor(now.getTime() / 60_000) * 60_000 - into * 60_000);
  return lastAt && new Date(lastAt) >= start ? null : start;
}

/** Words due for review first, then new ones, then the rest. Words sent lately wait until the others have had a turn. */
export function pickWord(cards: PushCard[], now: Date): PushCard | null {
  const restBefore = now.getTime() - REST_DAYS * 86_400_000;
  const sent = (c: PushCard) => (c.last_pushed_at ? new Date(c.last_pushed_at).getTime() : 0);
  const tier = (c: PushCard) => {
    if (sent(c) > restBefore) return 3;
    if (c.reps === 0) return 1;
    return new Date(c.next_review_at) <= now ? 0 : 2;
  };
  const order = (a: PushCard, b: PushCard) =>
    tier(a) - tier(b) || sent(a) - sent(b) || new Date(a.next_review_at).getTime() - new Date(b.next_review_at).getTime();
  return [...cards].sort(order)[0] ?? null;
}

/** Word and meaning, readable on the lock screen without a tap. Tapping opens the word on the writing pad. */
export function wordPayload(card: PushCard): PushPayload {
  const { lemma, transliteration, english, example } = card.payload;
  const meaning = transliteration ? `${transliteration} · ${english}` : english;
  return {
    title: lemma,
    body: example ? `${meaning}\n“${example}”` : meaning,
    url: `/study/write?language=${card.language}&card=${card.id}`,
    badge: false,
  };
}

/** What the timer needs from storage and the push service, so the run can be tested without either. */
export interface WordPushDeps {
  /** People with word notifications on and at least one phone signed up. */
  users(): Promise<WordPushUser[]>;
  /** Takes the slot for this person. False when another run already has it. */
  claim(userId: string, slot: Date, now: Date): Promise<boolean>;
  cards(userId: string): Promise<PushCard[]>;
  send(userId: string, payload: PushPayload): Promise<void>;
  markSent(userId: string, cardId: string, now: Date): Promise<void>;
}

/** Sends each person the word they are owed, if any. One person's problem does not stop the others. */
export async function sendWords(deps: WordPushDeps, now: Date): Promise<{ sent: number; failed: number }> {
  let sent = 0;
  let failed = 0;
  for (const user of await deps.users()) {
    try {
      const slot = owedSlot(now, user.timeZone, user.lastAt);
      if (!slot) continue;
      const card = pickWord(await deps.cards(user.id), now);
      if (!card || !(await deps.claim(user.id, slot, now))) continue;
      // Marked first: if the send fails, the next slot moves on to another word.
      await deps.markSent(user.id, card.id, now);
      await deps.send(user.id, wordPayload(card));
      sent++;
    } catch (err) {
      failed++;
      console.error("word notification failed", err instanceof Error ? err.message : err);
    }
  }
  return { sent, failed };
}
