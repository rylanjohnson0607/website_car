# Auction Desk

A mobile-friendly GitHub Pages site for your colon-separated vehicle export. Search by VIN, lot, make or model; filter and sort; inspect every supplied field and all eight valuation ranges; save a shortlist, maximum bids, outcomes, and notes in your browser; export notes as JSON.

## Set the Pastebin link

Alternatively, use **Import car list** on the website: choose a file or paste its text, provide a GitHub token with **Contents: write** access to this repository, and confirm. This replaces the shared inventory for everyone, disables Pastebin, and automatically starts a full photo rebuild. The current published site stays live until the new build succeeds. The token is sent only to GitHub and never saved. Local notes and bids remain on each device.

Windows C++ programs can call `UploadAuctionInventory(filePath, token)` from [scripts/inventory-upload.h](scripts/inventory-upload.h). A ready-to-run executable and source are available in [downloads/inventory-uploader.zip](downloads/inventory-uploader.zip); see [uploader instructions](scripts/UPLOADER.md). Uploads from the executable and website use the same atomic GitHub commit and server rebuild.

Edit **config.json** in this repository and put your Pastebin URL between the empty quotes for `pastebinUrl`, then commit. Example:

```json
{"title": "Auction Desk", "pastebinUrl": "https://pastebin.com/YourPasteID"}
```

Use a public or unlisted paste containing exactly the same colon-separated format as `data/inventory.txt`. Private pastes requiring sign-in are unsupported. Updating the same Pastebin URL updates the inventory on the next successful workflow run. You can also replace `data/inventory.txt` manually and leave the link blank.

## Publish on GitHub

1. Upload this folder's **contents** to the root of your repository, including `.github/workflows/pages.yml`.
2. Under **Settings → Pages**, select **GitHub Actions** as the source.
3. Under **Actions**, run **Refresh inventory and publish**, or push a commit to `main`.
4. Visit `https://rylanjohnson0607.github.io/website_car/` after deployment succeeds.

The workflow downloads the Pastebin server-side and publishes it with the site, avoiding browser CORS restrictions. It runs on pushes, manual dispatch, and a requested 15-minute schedule. GitHub can delay scheduled jobs. Refresh in the website reloads the latest **published** inventory; it does not trigger GitHub Actions. A failed download fails deployment and preserves the previously published site. Downloaded data is in the deployment artifact, not committed back to the repository. The included export is used until a link is configured.

## Data and device notes

- Tiles use exact-model-year automotive reference photos when auction images are absent or fail to load, including VINs present on the auction site. References come from verified year/make/model pages such as Kelley Blue Book, Cars.com, CARFAX, and other automotive listings; Wikipedia is not used. Every reference is overlaid with **PREVIEW — NOT THE ACTUAL CAR**. Trim and color can differ. Genuine auction images take priority, and reference images are not inserted into the auction gallery. `data/reference-catalog.json` stores verified photo links by year/make/model, and the scheduled build maps these to all inventory VINs in `data/reference-photos.json`. New year/model combinations require a verified catalog entry; otherwise the tile shows No image.

- Vehicle details load a sideways-scrollable photo gallery from `data/photos.json`. GitHub Actions refreshes this VIN index from the current public Hwy 515 presale report every scheduled deployment. It preserves the public report session and the View link's report context to access all exposed gallery photos. It stores links only; browsers load images directly from the auction image host. Tiles load previews automatically and check for a refreshed published index every minute while visible. Cars absent from the current public list show **No image**; network/index failures show an error rather than claiming no photos exist.

- **Scan VIN** reads Code 39, Code 128, QR, Data Matrix and PDF417 barcodes using the bundled ZXing multi-format reader. It needs camera permission and HTTPS for live scanning. You can also choose a barcode photo or enter/paste the barcode text. Matching is against full VINs in the current inventory; successful scans clear filters, restore lot order and highlight the car. Images are decoded locally and are not uploaded. Printed VIN text without a barcode is not supported by the camera reader.
- Search `A27` for an exact lot, or `A` for all lane A cars. `AXX` and `A*` are not wildcards.
- The separate **Jump to** box accepts lot, VIN, make/model, or other vehicle text. It restores the full run list in lot order and highlights the first match instead of filtering it.
- Opening **Scan VIN** automatically starts the camera (the browser still controls its permission prompt). It uses a high-resolution camera feed, continuous focus where supported, ZXing's more thorough decoding mode, and native barcode detection where supported. Use the camera selector if your phone chooses a blurry lens. Closing the scanner stops camera access; reopening starts it automatically.

- Field order: 21 vehicle fields, 12 private-party values, 12 trade-in values, then engine, transmission, style, extra info, drive, keys, and optional auction / lot. Values are low / midpoint / high for Fair, Good, Very good, Excellent, as confirmed in the C++ exporter.
- `-1` is displayed as unavailable. Unidentified source fields are retained under their field number rather than assigned guessed meanings.
- Notes, bids, outcomes, and favorites are local to each browser. They do not sync between phones. Export your notes before clearing browser data. The page does not support importing notes yet.
- This is a public website: inventory in the repo or published feed is visible to visitors. No credentials are needed in config.json.
- An already open page retains loaded cars through a connection loss. Reloading offline is not supported.

## Local checks

## Full refresh from the website

Click **Full refresh**, enter a GitHub token limited to this repository with **Actions: write**, check the confirmation box, and click **Confirm full refresh**. The token is sent directly to GitHub for workflow dispatch, cleared from the form, and never saved in browser storage or the repository. GitHub Pages is static, so this administrator authentication is needed to start the server job safely.

The server reloads Pastebin, clears only generated photo manifests in its temporary checkout, fetches current auction galleries, rebuilds exact-year reference mappings from the verified catalog, checks reference image headers and alternatives, and republishes. It preserves the previous deployment on failure. Notes, bids and favorites remain in local browser storage. The website reports progress and reloads inventory/photos after success. The normal Refresh button only reloads published data.

The verified year/model source catalog remains intact; a full rebuild does not perform a new Google search for unknown model years. New year/model combinations need a catalog entry.

Run `node --test tests.cjs` and `python scripts/sync-feed.py`. Preview with `python -m http.server 8000` from this folder, then open `http://localhost:8000`.
