# Word Trainer

A mobile word grid, dictionary and asynchronous challenge trainer. The standalone source works for local play. For Google sign-in, cloud history and automatic match results, copy `.env.example` to `.env` and set the Firebase web API key for this project. Use Node 22 or later.

```sh
node --env-file=.env build.mjs
firebase deploy --only hosting --project word-hunt-trainer
```

Serve only the generated `dist/` directory. The browser receives the public web key. Firestore rules enforce access. Keep private credentials out of the build, public files, and repository. The checked-in rules mirror the version published in the console. Hosting deploys leave those rules unchanged.
