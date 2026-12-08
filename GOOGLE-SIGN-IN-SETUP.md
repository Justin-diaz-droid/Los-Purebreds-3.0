# Turning on Google sign-in for PureTube

Do this once. It is free. Until it's done, the Sync & data page says sign-in isn't set up.

## 1. Google (console.cloud.google.com)
1. Create a new project (any name, for example "Purebreds").
2. APIs & Services > Library > search **YouTube Data API v3** > Enable.
3. Open **Google Auth Platform**. Fill in the app name and your email, and pick **External**.
4. Under **Audience**, choose one:
   - **Testing:** add each person's Gmail as a test user (up to 100). Their sign-in ends after 7 days.
   - **Publish app (In production):** sign-ins aren't cut off after 7 days. Without Google's verification, people see an "unverified app" warning, and there is a lifetime limit of 100 users.
5. Under **Clients** > Create client > type **TVs and Limited Input devices**.
6. Copy the **Client ID** and **Client secret** right away.

## 2. Cloudflare
Workers & Pages > los-purebreds-chat > Settings > Variables and Secrets. Add two entries of type **Secret**:
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`

Press Deploy. Never put the secret in GitHub or in the chat.

## 3. Try it
Upload the new `src/worker.js`, `public/index.html` and `source/index.html`. Open your site, then PureTube > Sync & data > Sign in with Google.

## Good to know
- It copies subscriptions (up to 400) and liked videos (up to 200). It does not copy watch history or Watch later.
- The permission is view-only, so liking or subscribing in PureTube changes nothing on YouTube.
- Signing out also cancels the permission at Google, which can sign that person out on their other devices too.
- You run the Worker, so friends are trusting you with view access to their YouTube account.
- Only type a code you started yourself.
- Videos already copied stay after sign-out. "Delete my PureTube data" removes them.
