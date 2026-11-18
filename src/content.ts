((): void => {
  const PRODUCT_PAGE_PATH_PATTERN = /\/(?:dp|gp\/product)\/([A-Z0-9]{10})(?:[/?]|$)/i;
  const BESTSELLER_LINK_SELECTOR = [
    'a[href*="/gp/bestsellers/"]',
    'a[href*="/bestsellers/"]'
  ].join(',');
  const RANK_PATTERN = /#\s*([0-9][0-9.,\s\u00a0]*)/g;
  const LABELED_RANK_PATTERN = /#\s*([0-9][0-9.,\s\u00a0]*)\s+in\s+([^#\n(]+)/gi;
  const RANK_LABELS = [
    'best sellers rank',
    'best seller rank',
    'bestseller-rang',
    'classement des meilleures ventes',
    'clasificación en los más vendidos',
    'classifica bestseller',
    'ranking dos mais vendidos',
    'bestsellersrang',
    'bästsäljarrankning',
    'ranking najlepiej sprzedających się produktów',
    'en çok satanlar sıralaması',
    '売れ筋ランキング'
  ];
  const EXTRACTION_DEBOUNCE_MS = 450;
  const FETCH_TIMEOUT_MS = 8000;

  let storedLinks: BsrLink[] = [];
  let storedReview: BsrReviewSummary | null = null;
  let storedOffer: BsrOfferSummary | null = null;
  let scanSource: BsrScanSource | null = null;
  let scannedAt = 0;
  let extractionTimeout: number | undefined;
  let lastPageUrl = getComparablePageUrl();
  let lastBadgeSignature = '';
  let sourceScanInFlight: Promise<void> | null = null;

  function isRecordValue(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
  }

  function isGetBsrDataRequest(message: unknown): message is GetBsrDataRequest {
    return (
      isRecordValue(message) &&
      message.type === 'GET_BSR_DATA' &&
      (message.refresh === undefined || typeof message.refresh === 'boolean')
    );
  }

  function isAmazonProductPage(): boolean {
    return PRODUCT_PAGE_PATH_PATTERN.test(window.location.pathname);
  }

  function getComparablePageUrl(): string {
    return `${window.location.origin}${window.location.pathname}${window.location.search}`;
  }

  function normalizeText(value: string): string {
    return value.replace(/\s+/g, ' ').trim();
  }

  function parseRankValue(value: string): number | null {
    const digits = value.replace(/\D/g, '');
    if (digits.length === 0) {
      return null;
    }

    const rankValue = Number.parseInt(digits, 10);
    return Number.isSafeInteger(rankValue) && rankValue > 0 ? rankValue : null;
  }

  function toAbsoluteUrl(href: string | null, baseUrl: string): string | null {
    if (href === null || href.length === 0) {
      return null;
    }

    try {
      return new URL(href, baseUrl).href;
    } catch {
      return null;
    }
  }

  function getRankBeforeAnchor(anchor: HTMLAnchorElement, scope: Element): number | null {
    try {
      const range = anchor.ownerDocument.createRange();
      range.setStart(scope, 0);
      range.setEndAfter(anchor);

      const prefix = range.toString();
      const matches = [...prefix.matchAll(RANK_PATTERN)];
      const lastMatch = matches.at(-1)?.[1];
      return lastMatch === undefined ? null : parseRankValue(lastMatch);
    } catch {
      return null;
    }
  }

  function addResult(
    results: BsrLink[],
    seen: Set<string>,
    rankValue: number,
    categoryValue: string,
    href: string | null
  ): void {
    const category = normalizeText(categoryValue)
      .replace(/^see top\s+\d+\s+in\s+/i, '')
      .replace(/^in\s+/i, '')
      .replace(/\s*\([^)]*\)\s*$/, '')
      .trim();
    if (category.length === 0) {
      return;
    }

    const key = `${rankValue}|${category.toLocaleLowerCase()}`;
    if (seen.has(key)) {
      return;
    }

    seen.add(key);
    results.push({
      rank: `#${rankValue.toLocaleString('en-US')}`,
      rankValue,
      category,
      href
    });
  }

  function extractLinkedRanks(
    root: ParentNode,
    baseUrl: string,
    results: BsrLink[],
    seen: Set<string>
  ): void {
    const anchors = root.querySelectorAll<HTMLAnchorElement>(BESTSELLER_LINK_SELECTOR);

    for (const anchor of anchors) {
      const category = normalizeText(anchor.textContent ?? '');
      const scope = anchor.closest('li, td, tr') ?? anchor.parentElement;
      if (category.length === 0 || scope === null) {
        continue;
      }

      const rankValue = getRankBeforeAnchor(anchor, scope);
      if (rankValue === null) {
        continue;
      }

      addResult(
        results,
        seen,
        rankValue,
        category,
        toAbsoluteUrl(anchor.getAttribute('href'), baseUrl)
      );
    }
  }

  function extractUnlinkedRanks(
    root: ParentNode,
    results: BsrLink[],
    seen: Set<string>
  ): void {
    const candidates = root.querySelectorAll<HTMLElement>('th, li');

    for (const candidate of candidates) {
      const text = normalizeText(candidate.textContent ?? '');
      const lowerText = text.toLocaleLowerCase();
      if (!RANK_LABELS.some((label) => lowerText.includes(label))) {
        continue;
      }

      for (const match of text.matchAll(LABELED_RANK_PATTERN)) {
        const rankText = match[1];
        const category = match[2];
        if (rankText === undefined || category === undefined) {
          continue;
        }

        const rankValue = parseRankValue(rankText);
        if (rankValue !== null) {
          addResult(results, seen, rankValue, category, null);
        }
      }
    }
  }

  function extractBsrLinks(root: ParentNode, baseUrl: string): BsrLink[] {
    const results: BsrLink[] = [];
    const seen = new Set<string>();

    extractLinkedRanks(root, baseUrl, results, seen);
    extractUnlinkedRanks(root, results, seen);

    return results.sort((first, second) => first.rankValue - second.rankValue);
  }

  function parseRatingValue(value: string): number | null {
    const normalizedValue = value.replace(',', '.');
    const match = normalizedValue.match(/(?:^|\s)([0-5](?:\.\d+)?)(?=\s|$)/);
    if (match?.[1] === undefined) {
      return null;
    }

    const rating = Number.parseFloat(match[1]);
    return Number.isFinite(rating) && rating >= 0 && rating <= 5 ? rating : null;
  }

  function parseRatingCount(value: string | number): number | null {
    if (typeof value === 'number') {
      return Number.isSafeInteger(value) && value >= 0 ? value : null;
    }

    const candidates = value
      .match(/[0-9][0-9.,\s\u00a0]*/g)
      ?.map((candidate) => Number.parseInt(candidate.replace(/\D/g, ''), 10))
      .filter((candidate) => Number.isSafeInteger(candidate)) ?? [];
    return candidates.length > 0 ? Math.max(...candidates) : null;
  }

  function findReviewInStructuredData(value: unknown): BsrReviewSummary | null {
    if (Array.isArray(value)) {
      for (const item of value) {
        const result = findReviewInStructuredData(item);
        if (result !== null) {
          return result;
        }
      }
      return null;
    }

    if (!isRecordValue(value)) {
      return null;
    }

    const aggregateRating = value.aggregateRating;
    if (isRecordValue(aggregateRating)) {
      const rawRating = aggregateRating.ratingValue;
      const rawCount = aggregateRating.ratingCount ?? aggregateRating.reviewCount;
      const rating = typeof rawRating === 'number'
        ? rawRating
        : typeof rawRating === 'string'
          ? parseRatingValue(rawRating)
          : null;
      const ratingCount =
        typeof rawCount === 'number' || typeof rawCount === 'string'
          ? parseRatingCount(rawCount)
          : null;

      if (
        rating !== null &&
        rating >= 0 &&
        rating <= 5 &&
        ratingCount !== null
      ) {
        return { rating, ratingCount };
      }
    }

    const graph = value['@graph'];
    return graph === undefined ? null : findReviewInStructuredData(graph);
  }

  function extractReviewSummary(root: ParentNode): BsrReviewSummary | null {
    const ratingCandidates = [
      root.querySelector<HTMLElement>('#acrPopover')?.getAttribute('title'),
      root.querySelector<HTMLElement>('#acrPopover')?.getAttribute('aria-label'),
      root.querySelector<HTMLElement>('#averageCustomerReviews .a-icon-alt')?.textContent,
      root.querySelector<HTMLElement>('[data-hook="rating-out-of-text"]')?.textContent
    ];
    const countCandidates = [
      root.querySelector<HTMLElement>('#acrCustomerReviewText')?.textContent,
      root.querySelector<HTMLElement>('[data-hook="total-review-count"]')?.textContent
    ];

    const rating = ratingCandidates
      .filter((candidate): candidate is string => candidate !== null && candidate !== undefined)
      .map(parseRatingValue)
      .find((candidate): candidate is number => candidate !== null) ?? null;
    const ratingCount = countCandidates
      .filter((candidate): candidate is string => candidate !== null && candidate !== undefined)
      .map(parseRatingCount)
      .find((candidate): candidate is number => candidate !== null) ?? null;

    if (rating !== null && ratingCount !== null) {
      return { rating, ratingCount };
    }

    for (const script of root.querySelectorAll<HTMLScriptElement>('script[type="application/ld+json"]')) {
      try {
        const structuredData: unknown = JSON.parse(script.textContent ?? '');
        const structuredReview = findReviewInStructuredData(structuredData);
        if (structuredReview !== null) {
          return structuredReview;
        }
      } catch {
        continue;
      }
    }

    return null;
  }

  function getElementText(root: ParentNode, selector: string): string | null {
    const text = normalizeText(root.querySelector<HTMLElement>(selector)?.textContent ?? '');
    return text.length > 0 ? text : null;
  }

  function extractOfferSummary(root: ParentNode): BsrOfferSummary | null {
    let soldBy = getElementText(root, '[tabular-attribute-name="Sold by"]');
    let shipsFrom = getElementText(root, '[tabular-attribute-name="Ships from"]');
    soldBy = soldBy?.replace(/^sold by\s*/i, '').trim() || null;
    shipsFrom = shipsFrom?.replace(/^ships from\s*/i, '').trim() || null;

    if (soldBy === null || shipsFrom === null) {
      const merchantText = getElementText(
        root,
        '#merchant-info, #merchantInfoFeature_feature_div, #shipsFromSoldByInsideBuyBox_feature_div'
      );

      if (merchantText !== null) {
        const combinedMatch = merchantText.match(/ships from and sold by\s+(.+?)(?:\.|$)/i);
        if (combinedMatch?.[1] !== undefined) {
          const party = normalizeText(combinedMatch[1]);
          shipsFrom ??= party;
          soldBy ??= party;
        }

        const splitMatch = merchantText.match(
          /ships from\s+(.+?)\s+sold by\s+(.+?)(?:\.|$)/i
        );
        if (splitMatch?.[1] !== undefined && splitMatch[2] !== undefined) {
          shipsFrom ??= normalizeText(splitMatch[1]);
          soldBy ??= normalizeText(splitMatch[2]);
        }

        const fulfilledMatch = merchantText.match(
          /sold by\s+(.+?)\s+and fulfilled by amazon/i
        );
        if (fulfilledMatch?.[1] !== undefined) {
          soldBy ??= normalizeText(fulfilledMatch[1]);
          shipsFrom ??= 'Amazon';
        }
      }
    }

    return soldBy === null && shipsFrom === null ? null : { soldBy, shipsFrom };
  }

  function updateBadge(): void {
    const lowestRank = storedLinks[0]?.rankValue ?? null;
    const signature = `${storedLinks.length > 0}|${lowestRank ?? ''}`;
    if (signature === lastBadgeSignature) {
      return;
    }

    lastBadgeSignature = signature;
    const message: UpdateBadgeRequest = {
      type: 'UPDATE_BADGE',
      hasResults: storedLinks.length > 0,
      lowestRank
    };

    void chrome.runtime.sendMessage(message).catch((error: unknown) => {
      console.debug('Badge update failed:', error);
    });
  }

  function storeResults(links: BsrLink[], source: BsrScanSource): void {
    storedLinks = links;
    scanSource = links.length > 0 ? source : null;
    scannedAt = Date.now();
    updateBadge();
  }

  function scanLivePage(): BsrLink[] {
    if (!isAmazonProductPage()) {
      storeResults([], 'live-page');
      return [];
    }

    const links = extractBsrLinks(document, window.location.href);
    const review = extractReviewSummary(document);
    const offer = extractOfferSummary(document);
    if (review !== null || storedReview === null) {
      storedReview = review;
    }
    if (offer !== null || storedOffer === null) {
      storedOffer = offer;
    }
    if (links.length > 0 || storedLinks.length === 0 || scanSource === 'live-page') {
      storeResults(links, 'live-page');
    }
    return links;
  }

  async function scanPageSource(): Promise<void> {
    const liveLinks = scanLivePage();
    if (liveLinks.length > 0 || !isAmazonProductPage()) {
      return;
    }

    if (sourceScanInFlight !== null) {
      await sourceScanInFlight;
      return;
    }

    sourceScanInFlight = (async (): Promise<void> => {
      const requestedPageUrl = getComparablePageUrl();
      const requestUrl = window.location.href;
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

      try {
        const response = await fetch(requestUrl, {
          cache: 'force-cache',
          credentials: 'include',
          signal: controller.signal
        });
        if (!response.ok) {
          return;
        }

        const html = await response.text();
        const sourceDocument = new DOMParser().parseFromString(html, 'text/html');
        const sourceLinks = extractBsrLinks(sourceDocument, response.url || requestUrl);
        const sourceReview = extractReviewSummary(sourceDocument);
        const sourceOffer = extractOfferSummary(sourceDocument);
        if (getComparablePageUrl() === requestedPageUrl) {
          storedReview ??= sourceReview;
          storedOffer ??= sourceOffer;
          if (sourceLinks.length > 0) {
            storeResults(sourceLinks, 'page-source');
          }
        }
      } catch (error: unknown) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          console.debug('Page-source scan failed:', error);
        }
      } finally {
        window.clearTimeout(timeout);
      }
    })();

    try {
      await sourceScanInFlight;
    } finally {
      sourceScanInFlight = null;
    }
  }

  function getResponse(): GetBsrDataResponse {
    return {
      isAmazonProductPage: isAmazonProductPage(),
      pageUrl: window.location.href,
      links: storedLinks,
      review: storedReview,
      offer: storedOffer,
      source: scanSource,
      scannedAt
    };
  }

  function resetForNavigation(): void {
    const pageUrl = getComparablePageUrl();
    if (pageUrl === lastPageUrl) {
      return;
    }

    lastPageUrl = pageUrl;
    storedLinks = [];
    storedReview = null;
    storedOffer = null;
    scanSource = null;
    scannedAt = 0;
    lastBadgeSignature = '';
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    const incomingMessage: unknown = message;
    if (!isGetBsrDataRequest(incomingMessage)) {
      return;
    }

    resetForNavigation();

    if (incomingMessage.refresh === true) {
      void scanPageSource().then(() => sendResponse(getResponse()));
      return true;
    }

    scanLivePage();
    sendResponse(getResponse());
    return;
  });

  if (!isAmazonProductPage()) {
    return;
  }

  scanLivePage();

  const observer = new MutationObserver(() => {
    if (extractionTimeout !== undefined) {
      window.clearTimeout(extractionTimeout);
    }

    extractionTimeout = window.setTimeout(() => {
      resetForNavigation();
      scanLivePage();
    }, EXTRACTION_DEBOUNCE_MS);
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true
  });
})();
