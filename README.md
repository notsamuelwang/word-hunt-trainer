# Word Trainer

[Play Word Trainer](https://notsamuelwang.github.io/word-hunt-trainer/) on a phone or computer. Practice solo, look up word patterns or send a friend the same board.

## Publishing

GitHub Pages publishes the contents of `dist/` after a push to `main`. The build uses the repository's `FIREBASE_WEB_API_KEY` Actions secret. Only the deploy job receives Pages write permission.

To build locally, copy `.env.example` to `.env`, supply the Firebase web API key and use Node 22 or later.

```sh
node --env-file=.env build.mjs
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

The browser receives the [public Firebase web identifier](https://firebase.google.com/docs/projects/api-keys). Keep private credentials, service-account keys, personal board files and exports outside the site and Git history. Never put them in the web build.

## Data access

Sign in through History to sync rounds to a Google account. Guests can play locally. Challenges use a private invitation link and exchange submitted word lists through Firebase. Anyone with the link can join an available seat, so send it only to your intended opponent.

The deployed Firestore rules control data access. The copy in `firestore.rules` documents those rules. Publishing Pages leaves them unchanged.
