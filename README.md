# Wishbell

Birthday, anniversary and occasion reminders with one-tap WhatsApp wishes. No framework, no build step.

## Deploy (free Cloudflare account, one time)

    npm install
    npx wrangler login
    npx wrangler d1 create wishbell        # copy the database_id into wrangler.toml
    npm run db                             # creates the tables
    npm run keys                           # prints two keys
    # put VAPID_PUBLIC and your email in wrangler.toml
    npx wrangler secret put VAPID_PRIVATE  # paste the private key
    npm run deploy

Open the https URL on your phone, then "Add to Home screen" (required on iPhone for notifications).
Tap the bell, choose "Turn on notifications", then "Send a test".

Keep the same keys forever. New keys break existing subscriptions.

## Run locally

Put `VAPID_PRIVATE=...` in `.dev.vars`, then:

    npx wrangler d1 execute wishbell --local --file=schema.sql
    npm run dev
    npm test            # Node 22 or newer

## How reminders work

The phone works out every reminder time (day before and on the day, in your time zone) and uploads them.
A cron job on the server checks every minute and sends what is due. Failed sends are retried until midnight.
If you travel to another time zone, open the app once so the times update.

## Privacy

Names, list IDs, reminder text (which can include the age) and times are stored on your server.
Phone numbers and your messages stay on the phone. Back up from the bell menu.

## Limits

- Delivery depends on the phone. On Android, set Chrome / Wishbell battery use to unrestricted.
- WhatsApp gives websites no way to schedule or send. Press and hold send inside WhatsApp (10 minutes to 14 days ahead).
- The server sends up to 15 reminders a minute, which suits you and a few friends, not a public launch.
