import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { vapidFromEnv } from "@/lib/push";
import { sendWords } from "@/lib/word-push";
import { supabaseWordPush } from "@/lib/word-push-store";

export const maxDuration = 60;

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Called by the Vercel timer (vercel.json), which sends CRON_SECRET. Nobody is signed in here, so the secret is the gate. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not set." }, { status: 503 });
  if (!timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${secret}`))) {
    return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  }
  // Checked before any slot is taken: a preview deployment without the keys must not use up the real one's slots.
  if (!vapidFromEnv()) return NextResponse.json({ sent: 0, skipped: "no push keys" });
  try {
    return NextResponse.json(await sendWords(supabaseWordPush(), new Date()));
  } catch (err) {
    console.error("word notifications skipped", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Could not send the words." }, { status: 500 });
  }
}
