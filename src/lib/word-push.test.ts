import { describe, expect, it, vi } from "vitest";
import { isTimeZone, owedSlot, pickWord, sendWords, wordPayload, type PushCard, type WordPushDeps } from "./word-push";

const LA = "America/Los_Angeles";
// 8:00 in Los Angeles in January is 16:00 UTC.
const at = (utc: string) => new Date(`2027-01-05T${utc}Z`);
const now = at("16:00:00");
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000).toISOString();

const card = (id: string, over: Partial<PushCard> = {}): PushCard => ({
  id,
  language: "es",
  payload: { lemma: id, english: `${id} in English`, part_of_speech: "noun", example: "" },
  reps: 0,
  next_review_at: daysAgo(1),
  last_pushed_at: null,
  ...over,
});

describe("owedSlot", () => {
  it("owes ten words between 8:00 and 20:00 local time when the timer runs every 10 minutes", () => {
    let last: string | null = null;
    const sent: string[] = [];
    for (let m = 0; m < 24 * 60; m += 10) {
      const t = new Date(at("08:00:00").getTime() + m * 60_000);
      if (owedSlot(t, LA, last)) {
        last = t.toISOString();
        sent.push(t.toLocaleTimeString("en-GB", { timeZone: LA, hour: "2-digit", minute: "2-digit" }));
      }
    }
    expect(sent).toEqual(["08:00", "09:20", "10:40", "12:00", "13:20", "14:40", "16:00", "17:20", "18:40", "20:00"]);
  });

  it("works in a time zone with a half-hour offset", () => {
    expect(owedSlot(at("04:30:00"), "Asia/Tehran", null)).toEqual(at("04:30:00"));
  });

  it("catches a slightly late run, and skips a very late one", () => {
    expect(owedSlot(at("16:12:40"), LA, null)).toEqual(at("16:00:00"));
    expect(owedSlot(at("16:35:00"), LA, null)).toBeNull();
  });

  it("is quiet before 8:00 and at night", () => {
    expect(owedSlot(at("15:59:00"), LA, null)).toBeNull();
    expect(owedSlot(at("05:20:00"), LA, null)).toBeNull();
  });
});

describe("pickWord", () => {
  it("prefers words due for review, then new ones, then the rest", () => {
    const later = card("later", { reps: 2, next_review_at: daysAgo(-5) });
    const fresh = card("fresh");
    const due = card("due", { reps: 2 });
    expect(pickWord([later, fresh, due], now)?.id).toBe("due");
    expect(pickWord([later, fresh], now)?.id).toBe("fresh");
    expect(pickWord([later], now)?.id).toBe("later");
    expect(pickWord([], now)).toBeNull();
  });

  it("goes through every word before repeating, even with a tiny deck", () => {
    const cards = [card("a", { reps: 1 }), card("b"), card("c", { reps: 1, next_review_at: daysAgo(-5) })];
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      const t = new Date(now.getTime() + i * 80 * 60_000);
      const picked = pickWord(cards, t)!;
      picked.last_pushed_at = t.toISOString();
      seen.push(picked.id);
    }
    expect(seen).toEqual(["a", "b", "c", "a", "b", "c"]);
  });
});

describe("wordPayload", () => {
  it("shows the word and its meaning, and opens the word on the writing pad", () => {
    const c = card("id1", { payload: { lemma: "gato", english: "cat", part_of_speech: "noun", example: "el gato duerme" } });
    expect(wordPayload(c)).toEqual({ title: "gato", body: "cat\n“el gato duerme”", url: "/study/write?language=es&card=id1", badge: false });
  });
  it("adds the Latin spelling for Farsi", () => {
    const c = card("id2", { language: "fa", payload: { lemma: "گربه", transliteration: "gorbe", english: "cat", part_of_speech: "noun", example: "" } });
    expect(wordPayload(c)).toMatchObject({ title: "گربه", body: "gorbe · cat" });
  });
});

describe("sendWords", () => {
  function deps(over: Partial<WordPushDeps> = {}) {
    return {
      users: vi.fn(async () => [{ id: "u1", timeZone: LA, lastAt: null }, { id: "u2", timeZone: LA, lastAt: null }]),
      claim: vi.fn(async () => true),
      cards: vi.fn(async (userId: string) => [card(`${userId}-word`)]),
      send: vi.fn(async () => undefined),
      markSent: vi.fn(async () => undefined),
      ...over,
    };
  }

  it("sends each person a word from their own list and marks it", async () => {
    const d = deps();
    expect(await sendWords(d, now)).toEqual({ sent: 2, failed: 0 });
    expect(d.send).toHaveBeenCalledWith("u1", expect.objectContaining({ title: "u1-word" }));
    expect(d.send).toHaveBeenCalledWith("u2", expect.objectContaining({ title: "u2-word" }));
    expect(d.markSent).toHaveBeenCalledWith("u1", "u1-word", now);
  });

  it("does not send when another run took the slot, or the list is empty", async () => {
    const taken = deps({ claim: async () => false });
    await sendWords(taken, now);
    expect(taken.send).not.toHaveBeenCalled();
    const empty = deps({ cards: async () => [] });
    await sendWords(empty, now);
    expect(empty.claim).not.toHaveBeenCalled();
  });

  it("keeps going when one person fails", async () => {
    const d = deps({
      cards: async (id) => {
        if (id === "u1") throw new Error("boom");
        return [card("ok")];
      },
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await sendWords(d, now)).toEqual({ sent: 1, failed: 1 });
  });
});

describe("isTimeZone", () => {
  it("accepts real zones only", () => {
    expect(isTimeZone(LA)).toBe(true);
    expect(isTimeZone("Not/AZone")).toBe(false);
    expect(isTimeZone(null)).toBe(false);
  });
});
