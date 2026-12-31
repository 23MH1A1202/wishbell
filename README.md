# Wishbell

Birthday, anniversary and occasion reminders with one-tap WhatsApp wishes. No framework, no build step.

- Reminders the day before and on the day, even when the app is closed
- Import assistant: paste a list, CSV or contacts file
- Suggested wishes, opened straight in WhatsApp
- Groups, search, light and dark themes, backup and calendar export

## Deploy

    npm install
    npm run deploy

First-time setup on a new Cloudflare account:

    npx wrangler login
    npx wrangler d1 create wishbell        # put the database_id in wrangler.toml
    npm run db
    npm run keys                           # put VAPID_PUBLIC and your email in wrangler.toml
    npm run deploy
    npx wrangler secret put VAPID_PRIVATE

Keep the same keys forever. Editing on GitHub does not update the live site; deploy after pulling.

## Develop

    npm test       # Node 22 or newer
    npm run dev    # needs .dev.vars with VAPID_PRIVATE; the AI binding needs a Cloudflare login

## Privacy

The server stores names, list IDs, reminder text and times. Phone numbers stay on the phone.
The import assistant reads simple lines on the phone. Other lines are sent to Cloudflare Workers AI
with phone numbers hidden, and the Worker does not store them.

## Limits

- Delivery depends on the phone. Set the browser's battery use to unrestricted on Android.
- WhatsApp cannot be scheduled by a website. Press and hold send inside WhatsApp.
- Workers AI has a free daily allowance. When it runs out, simple lines still import.
