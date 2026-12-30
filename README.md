# Makan Nearby

Type where you are, or tap **Near me**, and see the food spots from [Best Food Malaysia](https://www.youtube.com/@bestfoodmy) videos, nearest first, as a list and on a map. Everything it uses is free.

## Put it online

1. Sign in to [github.com](https://github.com) and create a new repository, for example `makan`. Choose **Public**, because free hosting needs that. Add nothing else to it.
2. On the new repository's page, click **uploading an existing file**. Open the unzipped `makan-map` folder, select everything inside it, drag it in, and click **Commit changes**.
3. Open **Settings > Pages**. Under **Source**, choose **GitHub Actions**.
4. Go back to the **Code** tab and choose **Add file > Create new file**. Name it exactly `.github/workflows/update.yml`. Paste in all the text from `COPY-ME-workflow.txt`, then click **Commit changes**.
5. Open the **Actions** tab and wait for the green tick. Your app is at `https://YOUR-NAME.github.io/makan/`.

Step 4 is separate because GitHub's upload page skips folders whose names start with a dot.

At this point the app shows a starter list from about 100 videos.

## Read the whole channel (free YouTube key)

Use a personal Google account. School and work accounts often block this.

1. Go to [console.cloud.google.com](https://console.cloud.google.com) and create a project. It does not need a billing account.
2. Search for **YouTube Data API v3** and click **Enable**.
3. Go to **APIs & Services > Credentials > Create credentials > API key**. Restrict it to YouTube Data API v3, leave application restrictions on **None**, and click **Create**. Copy the key.
4. In your GitHub repository, open **Settings > Secrets and variables > Actions > New repository secret**. Name it `YOUTUBE_API_KEY` and paste the key. Never put the key in a file, because the repository is public.
5. Open **Actions > Update and publish > Run workflow**.

From then on it updates itself every night at about 3:43 am Malaysia time.

## Get exact pins sooner (optional, free)

Most addresses need a map lookup. By default the nightly run uses OpenStreetMap, whose rules allow scheduled scripts only 4 lookups a minute, so it does 230 a night, newest videos first. Until its turn comes, a place shows as "somewhere in Puchong", say. The whole channel takes roughly two to three weeks.

To finish in a few nights, get a free key at [geoapify.com](https://www.geoapify.com) (3,000 lookups a day, no card) and save it as a second secret named `GEOAPIFY_KEY`.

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
| `COPY-ME-workflow.txt` | The text for `.github/workflows/update.yml`, which runs the update and publishes the site |

To follow another channel, change `CHANNEL` in `scripts/update.mjs`.

Unofficial and for personal use. Map data © OpenStreetMap contributors.
