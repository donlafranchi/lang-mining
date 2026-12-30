import { NextResponse } from "next/server";
import { currentUser, unauthorized } from "@/lib/auth";
import { UserFacingError } from "@/lib/sessions";
import { isTimeZone } from "@/lib/word-push";
import { setWordPush } from "@/lib/word-push-store";

/** Turns word notifications on or off for the signed-in person. On needs the phone's time zone. */
export async function PUT(request: Request) {
  const user = await currentUser();
  if (!user) return unauthorized();
  const body = (await request.json().catch(() => null)) as { on?: unknown; timeZone?: unknown } | null;
  if (typeof body?.on !== "boolean" || (body.on && !isTimeZone(body.timeZone))) {
    return NextResponse.json({ error: "That setting does not look right." }, { status: 400 });
  }
  try {
    await setWordPush(user.id, body.on ? (body.timeZone as string) : null);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof UserFacingError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("setWordPush failed", err);
    return NextResponse.json({ error: "Could not save that." }, { status: 500 });
  }
}
