/**
 * Turns a database error from saving a session into a message that says which one-time update is missing.
 * Returns null when the error is not one of those, so the caller keeps its generic message.
 */
export function explainSaveError(message: string): string | null {
  if (/'language' column/i.test(message)) {
    return "Farsi needs a one-time database update. Run supabase/migrations/0002_language.sql in the Supabase SQL Editor, then try again.";
  }
  if (/"delete_after"/i.test(message) && /not-null/i.test(message)) {
    return "This needs a one-time database update. Run supabase/migrations/0003_keep_source.sql in the Supabase SQL Editor, then try again.";
  }
  return null;
}

/** The deck needs migration 0004. Says so when its table is missing, otherwise returns null. */
export function explainDeckError(message: string): string | null {
  if (/deck_items/i.test(message) && /(does not exist|schema cache|could not find)/i.test(message)) {
    return "The deck needs a one-time database update. Run supabase/migrations/0004_deck.sql in the Supabase SQL Editor, then try again.";
  }
  return null;
}

/** Accounts need migration 0005. Says so when its table or column is missing, otherwise returns null. */
export function explainUsersError(message: string): string | null {
  const missing = /(does not exist|schema cache|could not find)/i.test(message);
  if (missing && (/app_users/i.test(message) || /'user_id' column/i.test(message) || /column "?user_id"?/i.test(message))) {
    return "Accounts need a one-time database update. Run supabase/migrations/0005_users.sql in the Supabase SQL Editor, then try again.";
  }
  return null;
}

/** The help setting needs migration 0006. Says so when its column is missing, otherwise returns null. */
export function explainSettingsError(message: string): string | null {
  if (/help_(es|fa)/i.test(message) && /(does not exist|schema cache|could not find)/i.test(message)) {
    return "Saving help levels needs a one-time database update. Run supabase/migrations/0006_user_help.sql in the Supabase SQL Editor, then try again.";
  }
  return null;
}

/** Word notifications need migration 0013. Says so when a column is missing, otherwise returns null. */
export function explainWordPushError(message: string): string | null {
  if (/word_push_|last_pushed_at/i.test(message) && /(does not exist|schema cache|could not find)/i.test(message)) {
    return "Word notifications need a one-time database update. Run supabase/migrations/0013_word_notifications.sql in the Supabase SQL Editor, then try again.";
  }
  return null;
}
