# Amazon Bestseller Extractor

> A focused Chrome extension for reading Amazon Best Sellers Rank data directly from product pages, without asking for access to the rest of the web.

Amazon Bestseller Extractor watches supported Amazon product pages, surfaces the strongest Best Sellers Rank as a toolbar badge, and opens an information-dense popup with the full category breakdown.

## Highlights

- Shows the best BSR value as a toolbar badge when rank data exists.
- Lists every detected BSR category in a compact, rank-sorted view.
- Scans both the live page and, when needed, the current page HTML so lazy product details do not require manual scrolling.
- Re-scans automatically when Amazon inserts product details into the page.
- Collapses Amazon's redundant “See Top 100 in …” and plain category links into one category row.
- Shows the customer rating and rating count, with a low-confidence warning only for small samples.
- Flags known third-party sellers or fulfillment while staying quiet for Amazon-supplied items.
- Adds a quick CamelCamelCamel shortcut for the current ASIN.
- Supports multiple Amazon storefronts.
- Follows the operating system light or dark theme.
- Stays disabled outside supported Amazon domains.
- Avoids broad page access permissions.

## How It Works

1. Open a supported Amazon storefront.
2. Visit a product page with a `/dp/` or `/gp/product/` URL.
3. The extension scans the live page for semantic Amazon bestseller links rather than depending on one exact product-details layout.
4. If the rank is not in the rendered DOM yet, opening the popup also scans the HTML returned for that same product URL.
5. A document-wide observer picks up details that Amazon inserts later as the page changes or scrolls.
6. If rank data exists, the toolbar badge shows the best rank found.
7. Click the extension icon to open the full BSR breakdown.

## What You See

### Toolbar badge

The orange badge shows the best available rank on the page, meaning the lowest numeric rank found across all categories. Large values are compacted to fit the toolbar, such as `1.2K` or `3M`.

- Badge visible: rank data was found on the current product page.
- No badge: the page is not a supported Amazon product page, or Amazon did not expose BSR data.

### Popup

The popup includes:

- The customer rating and rating count in the header when available.
- A low-confidence notice when fewer than 50 ratings are available.
- Conditional third-party seller and shipping notices.
- A dense list of detected BSR categories and links.
- A manual re-scan control.
- A direct CamelCamelCamel link for the current product.
- Automatic light and dark themes based on the system setting.

## Permission Model

This project is intentionally scoped down.

- The toolbar action is disabled by default.
- It only lights up on supported Amazon storefront domains.
- Content scripts run only on supported Amazon domains.
- The popup reads data from the Amazon content script instead of injecting code into arbitrary active tabs.
- If the live page has no rank data yet, the content script makes one same-origin request for the current product URL and parses that HTML locally.
- No extracted data is sent to external servers.

## Supported Amazon Domains

- amazon.com
- amazon.ca
- amazon.com.mx
- amazon.com.br
- amazon.com.au
- amazon.co.uk
- amazon.de
- amazon.fr
- amazon.it
- amazon.es
- amazon.nl
- amazon.se
- amazon.pl
- amazon.com.tr
- amazon.ae
- amazon.sa
- amazon.sg
- amazon.co.jp
- amazon.in
- amazon.eg
- amazon.com.be

## Install Locally

1. Clone or download this repository.
2. Install the development dependencies with `npm install`.
3. Build the extension scripts with `npm run build`.
4. Open `chrome://extensions/` in Chrome.
5. Enable Developer mode.
6. Click Load unpacked.
7. Select this project folder.
8. Pin the extension if you want the badge visible at all times.

## TypeScript Workflow

Chrome extensions do not execute TypeScript files directly. This project now keeps the source in `src/*.ts` and compiles the browser-facing files to `background.js`, `content.js`, and `popup.js` in the extension root so the manifest can continue to reference JavaScript.

- `npm run build` compiles the TypeScript sources.
- `npm run typecheck` validates the project without writing output.
- `npm run watch` recompiles on file changes during development.

If you change any TypeScript source, rebuild before reloading the unpacked extension in Chrome.

The repository also includes small browser fixtures under `tests/dp/` for
checking rank association, sorting, deduplication, and the page-source fallback.

## Privacy

- Reads only the currently open supported Amazon product page.
- Extracts BSR links from the live DOM and, as a fallback, the HTML for that same Amazon product URL.
- Sends nothing to a backend, database, or third-party API.
- Does not request broad temporary access to every site you browse.

## Development Notes

- Built as a Manifest V3 Chrome extension.
- Runtime files loaded by Chrome are compiled JavaScript artifacts generated from `src/*.ts`.
- Badge state is maintained per tab.
- Action availability is controlled declaratively for supported Amazon hosts.

## Roadmap Ideas

- Add storefront coverage for additional Amazon domains if needed.
- Automate the browser fixtures in CI.
