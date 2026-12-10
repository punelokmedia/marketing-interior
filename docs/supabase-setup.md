# Save form submissions in Supabase

The homepage quote form, free quote popup, contact page, and full home, kitchen and wardrobe estimate forms POST to `/api/leads`.
Estimate requests use the sources `Full Home Estimate`, `Kitchen Estimate` and `Wardrobe Estimate`. Their validated selections, city, expected start date and additional requirements are saved in the existing `message` column; no schema migration is required. These forms request a team-provided estimate and do not calculate prices automatically.
The server validates the fields and saves them to Supabase before returning success.
Existing Web3Forms email notifications run after the save and are best effort.
The blog newsletter is separate and is not connected by this integration.

1. Create a Supabase project at https://supabase.com/dashboard.
2. Open its SQL Editor and run `supabase/leads.sql` from this repository. Run it on existing projects too, before deploying the code that calls the new rate-limit function.
3. Find your project URL and create/copy a **secret** API key (`sb_secret_...`) in the project settings.
4. Create `.env.local` in the project root with:

   ```dotenv
   SUPABASE_URL=
   SUPABASE_SECRET_KEY=sb_secret
   NEXT_PUBLIC_TURNSTILE_SITE_KEY=
   TURNSTILE_SECRET_KEY=
   WEB3FORMS_ACCESS_KEY=
   ```

   Configure a managed Cloudflare Turnstile widget for the live hostname. The site key is public. Keep the Turnstile secret and Supabase key server-side. Configure the Web3Forms access key to retain email notifications.
5. Restart `npm run dev`. Add the production keys to Vercel before building, including the public site key, which Next.js embeds in the client bundle. Apply step 2 before deploying. Use Cloudflare's test keys with local development on `localhost`.
6. Submit a quote and contact request, then open **Table Editor → leads** to confirm the name, email, phone, message, source, WhatsApp preference, page URL and creation time appear.

Until the variables and table are configured, forms show an unavailable message instead of claiming a submission was saved.
The site needs a Next.js server runtime (not a static export).
The server validates the Turnstile token and uses Supabase to allow up to eight attempts per client in a ten-minute window shared across server instances. On Vercel it uses the platform-provided client IP. For another host, set `LEAD_TRUSTED_IP_HEADER` only when the ingress overwrites that header with a verified client IP and direct access to the app bypassing ingress is blocked. Without a trusted address, requests share a single bucket.

References: [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys), [REST API](https://supabase.com/docs/guides/api).
