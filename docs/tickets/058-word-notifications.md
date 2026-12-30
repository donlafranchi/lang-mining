# 058 Words from the study list as notifications
- About 10 a day, every 80 minutes from 8am to 8pm in the phone's time zone, a different word each time (Don's choice, Dec 2026). Word and meaning show on the lock screen.
- Order: words due for review, then new ones, then the rest. A word rests 3 days while there are others to send. Both languages.
- Tapping opens that word first on the writing pad. Being shown a word does not change its review schedule.
- Per person, off by default: Settings > Notifications > Send me words through the day.
- A Vercel schedule (vercel.json) calls /api/cron/words every 10 minutes, checked with CRON_SECRET. Migration 0013.
- The time zone is saved when words are turned on. After travelling, turn it off and on again.
- Not verified: real iPhone delivery.
- Not built: choosing the hours or the number per day.
