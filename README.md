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

Use Settings to change the randomly assigned guest name. Sign in with Google from Settings, History or a challenge to sync the username and private history. Players see the username you used for a match. Names are editable and do not verify identity.

Use Challenge to share a fresh board with a group before playing. To send a completed board, select Share beside the score in History or in review. Its invitation also includes your username and target score. Re-sharing the same attempt keeps everyone on one leaderboard. Anyone with the link can join, so only send it to the intended group. Older two-player links keep their original audience.

Group challenges accept one result per authenticated identity. Guest identities are browser-specific. Once a player submits, they can see all submitted usernames and scores and compare word lists. Scores are calculated from words valid on that board. This is friendly practice with client-side timing and scoring. The game does not independently verify who played or prevent someone from using a different guest session.

History checks recent and visible matches while the site is open. A guest match still awaiting a result may need to be opened in its original browser. Manual score links contain the submitted words. Local labels for older matches stay on the device.

The deployed Firestore rules control data access. The copy in `firestore.rules` documents those rules. Publishing Pages leaves them unchanged.
