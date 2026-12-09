# Email sign-up setup (one time)

Email accounts need a mail service to send the 4-digit code. Without one, the Create account button says email sign-up isn't set up.

1. Make a free account at **Resend** (resend.com) or **Brevo** (brevo.com). Both have free plans.
2. Add and verify the domain you send from (for example the one behind admin@yourdomain). Resend only sends to other people from a verified domain. Brevo may send from a Gmail address but those emails often land in spam.
3. Create an API key.
4. In Cloudflare, open the Worker > Settings > **Variables and secrets** > **Runtime** (not Build), and add:
   - `RESEND_API_KEY` (or `BREVO_API_KEY`) = the key, as a **Secret**
   - `MAIL_FROM` = the sender address, for example `admin@yourdomain.com`
   - optional `MAIL_NAME` = the sender name (default Purebreds)
5. Deploy. Never put the key in GitHub (the repo is public) or in chat.

Notes: the password never leaves the browser; the server keeps a hash. Logging in on a new device turns PureTube sync on there. A forgotten password cannot be recovered, because the data is encrypted with it.
