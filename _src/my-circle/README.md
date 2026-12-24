# My Circle

My Circle has a folder here like every other app, with one thing more: everyone who uses it has a page of their own,
such as `/my-circle/@theo_ok`. An invite from the app is a link to that page, and a phone that has the app opens the link
there instead. The app is in a repository of its own, and so is the reasoning: `docs/invites.md` there.

| File | What it is |
| --- | --- |
| `_src/static/my-circle/` | The overview, support, the privacy policy and the terms. A script makes the last two, so don't edit those by hand |
| `api/my-circle/person.mjs` | Someone's own page. It's made on the server, so a chat that shows a preview shows who is asking |
| `my-circle/invite.css`, `icon.svg`, `share.png` | Its look, the logo, and what a chat shows for someone who has no picture |
| `.well-known/apple-app-site-association` | Tells iPhones that links to `/my-circle/@…` belong to the app |
| `vercel.json` | Sends `/my-circle/@…` to the function, and Apple's file out as JSON. `_src/build.mjs` writes it |

The privacy policy promises that these pages don't count who visits. So they leave out `assets/track.js`, which is what
`"track": false` in their sources is for, and a test makes sure of it.

## Before it goes live

The page looks people up with the app's public key. That's no secret, because every copy of the app has it, but it doesn't
have to be in a public repository either. It belongs into this project's settings on Vercel, as an environment variable
for production and previews:

- `MY_CIRCLE_SUPABASE_KEY`, which is `SUPABASE_ANON_KEY` in the app's repository (`native/Config/App.xcconfig`)

Vercel only hands it to what's published after that. Without it the page works, but it only knows the username.

## Trying it out

```bash
node _src/my-circle/serve.mjs
```

Then open http://localhost:4173/my-circle/. For made-up people, start the stand-in from the app's repository and point the
website at it. Theo then has a page at http://localhost:4173/my-circle/@theo_ok.

```bash
node native/Tools/stand-in-backend.mjs
```

```bash
MY_CIRCLE_SUPABASE_URL=http://localhost:54321 MY_CIRCLE_SUPABASE_KEY=any node _src/my-circle/serve.mjs
```

The tests need neither:

```bash
node --test _src/my-circle/person.test.mjs
```

## When the privacy policy or the terms change

Both texts live in the app's repository. Change them there, then make the pages again:

```bash
node _src/my-circle/legal.mjs ../accountability-app/docs && node _src/build.mjs
```

## Once the Android app is on Google Play

It isn't public there yet (December 2026), so its page on Google Play is an error. An Android phone sees "My Circle isn’t
on Android yet." instead of a button to it. Two things change that:

1. Put the address into `STORES`, at the top of `api/my-circle/person.mjs`. The comment there has it.
2. Add `.well-known/assetlinks.json`, which does for Android what Apple's file does for iPhones. It holds the
   fingerprint of the key Google Play signs the app with. The Play Console has it under App signing, with the finished
   file to copy. Without it an invite opens in the browser on Android, app or no app.

## After publishing

iPhones only follow Apple's file when it comes from `www`, as JSON and without a redirect. This should say `200` and
`application/json`:

```bash
curl -sI https://www.orecci.com/.well-known/apple-app-site-association
```

They read Apple's copy of it, and Apple can take a day to fetch it. This shows whether it has:

```bash
curl -s https://app-site-association.cdn-apple.com/a/v1/www.orecci.com
```

The same goes for `assetlinks.json` once it's there. This shows what Google makes of it:

```bash
curl -s "https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://www.orecci.com&relation=delegate_permission/common.handle_all_urls"
```
