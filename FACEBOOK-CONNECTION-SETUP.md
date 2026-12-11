# Facebook Photo Studio connection setup

The Photo Studio now uses Meta OAuth instead of asking the site owner to copy a Page access token.

## Vercel environment variables

Add these to the Vercel project `subas-ghimire`:

- `META_APP_ID`: already configured for the preview branch.
- `META_APP_SECRET`: add as an **Encrypted** or **Sensitive** environment variable. Never commit it or paste it into chat.
- `META_GRAPH_API_VERSION`: optional; defaults to `v27.0`.

For the preview branch, target `Preview` and branch `feature/photo-studio-facebook-publishing`.

## Meta Developer settings

1. Add the Facebook Login product to the Meta app.
2. Enable the Web OAuth login setting.
3. Add this exact Valid OAuth Redirect URI:

```
https://subas-ghimire-git-feature-photo-studio-faceb-a1c7ec-my-voice-ai.vercel.app/api/facebook-auth?action=callback
```

4. Add the preview hostname to App Domains if Meta requests it.
5. Request/enable these permissions for the app: `pages_show_list`, `pages_read_engagement`, and `pages_manage_posts`.
6. Keep the app in Development mode until the app roles and permissions have been verified.

## User flow

Open Photo Studio → Connect Facebook → approve Meta's permission screen → choose the Page (for example, 24 hour) → Use This Page → Post Now.

The long-lived user token and selected Page token are encrypted with AES-256-GCM using `META_APP_SECRET` and stored in Secure, HttpOnly, SameSite=Lax cookies. Tokens are never returned to browser JavaScript. Disconnect clears the cookies.

Production environment variables and Production deployment must be configured separately after the owner approves the production release.
