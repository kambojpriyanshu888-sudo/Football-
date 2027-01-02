# Email OTP authentication migration

Run this migration in the Supabase SQL Editor before deploying the authentication API routes.

1. Create a Supabase project.
2. Open **SQL Editor → New query**.
3. Paste and run \`20270102_email_otp_auth.sql\`.
4. Confirm the functions beginning with \`sw_\` appear under Database → Functions.
5. Keep the Supabase service-role key private. It is used only by Vercel serverless functions.

The migration creates a private schema for user records, OTP hashes, rate-limit counters and sessions. It exposes no table directly to the browser. Only the server-only service role can execute the RPC functions.

## OTP and session rules

- Six digits from a cryptographic random generator.
- Five-minute expiry.
- One active OTP per email; a resend replaces the previous hash.
- One-time use; successful verification deletes the challenge row.
- Five incorrect attempts maximum per issued code.
- 60-second resend cooldown.
- Database-backed per-email, per-IP and per-email/IP request limits.
- Random 256-bit session cookie, stored only as an HMAC hash in the database.
- 30-day session lifetime; logout revokes the server-side record.

Do not expose \`SUPABASE_SERVICE_ROLE_KEY\` or \`OTP_HASH_SECRET\` in frontend code or commit them to Git.
