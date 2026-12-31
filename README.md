# Makan Nearby

Type where you are, or tap **Near me**, and see the food spots from [Best Food Malaysia](https://www.youtube.com/@bestfoodmy) videos, nearest first, as a list and on a map. Everything it uses is free.

## Put it online

GitHub keeps the files. Cloudflare hosts the app and runs the nightly update. Both are free.

1. Put these files in a GitHub repository named `makan`.
2. Sign up at [dash.cloudflare.com](https://dash.cloudflare.com). Open **Workers & Pages > Create application > GitHub**, connect GitHub, and pick `makan`.
3. Keep the project name `makan` and the deploy command `npx wrangler deploy`. Set the build command to `node scripts/update.mjs`. Click **Save and Deploy**.
4. Open the `workers.dev` address it gives you. It shows a starter list from about 100 videos.

## Read the whole channel

In the Worker, open **Settings > Build > Build variables and secrets** and add:

| Name | Value | Type |
| --- | --- | --- |
| `YOUTUBE_API_KEY` | Free key for YouTube Data API v3 from [console.cloud.google.com](https://console.cloud.google.com) | Secret |
| `GEOAPIFY_KEY` | Free key from [myprojects.geoapify.com](https://myprojects.geoapify.com), for exact pins | Secret |
| `SITE_URL` | The app's own address, so lookups from earlier nights are kept | Text |

Then start a new build. A build looks up addresses for up to 14 minutes, newest videos first. With the Geoapify key that is up to 2,500 a night, so the whole channel takes a few nights. Without it, OpenStreetMap's limit is 4 a minute, about 55 a night, which takes months. Until its turn comes, a place shows as "somewhere in Puchong", say.

Never put a key in a file, because the repository is public.

## Update every night by itself

1. In the Worker, open **Settings > Builds > Deploy Hooks**. Create one for the `main` branch and copy its address.
2. Open **Settings > Variables and Secrets > Add**. Choose **Secret**, name it `DEPLOY_HOOK_URL`, paste the address, and click **Deploy**.

It then rebuilds at 3:43 am Malaysia time. Change the time in `wrangler.jsonc` (it is in UTC).

## Put it on your phone

- **Android:** open the link in Chrome, then tap **Install app**, or Chrome's menu > **Add to Home screen**.
- **iPhone:** open it in Safari, then Share > **Add to Home Screen**.

## Fix a wrong pin

Edit `data/fixes.json`. Use the shop's name as shown in the app, or the video's ID, with the right latitude and longitude. To get those, right-click or long-press the spot in Google Maps. `"hide"` removes a place.

```json
{
  "Nasi Kandar Captain": [3.1197, 101.6204],
  "abc123XYZ_0": "hide"
}
```

## What is where

| Path | What it does |
| --- | --- |
| `site/` | The app itself |
| `site/data/areas.json` | Neighbourhoods, cities and malls it knows. Add your own. |
| `scripts/parse.mjs` | Reads place, address, hours and price from a video's title and description |
| `scripts/places.mjs` | Decides where the pin goes |
| `scripts/update.mjs` | The nightly update |
| `worker.js`, `wrangler.jsonc` | Cloudflare settings and the nightly trigger |

To follow another channel, change `CHANNEL` in `scripts/update.mjs`.

Unofficial and for personal use. Map data © OpenStreetMap contributors.
