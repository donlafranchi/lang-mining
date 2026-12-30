-- Words from the study list sent as phone notifications through the day.
-- The person's time zone (such as America/Los_Angeles). Null means word notifications are off.
alter table app_users add column if not exists word_push_tz text;
-- When the last word went out, so one time slot never sends twice.
alter table app_users add column if not exists word_push_at timestamptz;
-- When this card was last sent, so each notification is a different word.
alter table deck_items add column if not exists last_pushed_at timestamptz;
