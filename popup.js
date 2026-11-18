"use strict";
(() => {
    const GET_BSR_DATA_REQUEST = {
        type: 'GET_BSR_DATA',
        refresh: true
    };
    const LOW_CONFIDENCE_RATING_COUNT = 50;
    function isRecordValue(value) {
        return typeof value === 'object' && value !== null;
    }
    function isBsrLink(value) {
        return (isRecordValue(value) &&
            typeof value.rank === 'string' &&
            typeof value.rankValue === 'number' &&
            typeof value.category === 'string' &&
            (typeof value.href === 'string' || value.href === null));
    }
    function isReviewSummary(value) {
        return (isRecordValue(value) &&
            typeof value.rating === 'number' &&
            typeof value.ratingCount === 'number');
    }
    function isOfferSummary(value) {
        return (isRecordValue(value) &&
            (typeof value.soldBy === 'string' || value.soldBy === null) &&
            (typeof value.shipsFrom === 'string' || value.shipsFrom === null));
    }
    function isGetBsrDataResponse(value) {
        return (isRecordValue(value) &&
            typeof value.isAmazonProductPage === 'boolean' &&
            typeof value.pageUrl === 'string' &&
            Array.isArray(value.links) &&
            value.links.every(isBsrLink) &&
            (isReviewSummary(value.review) || value.review === null) &&
            (isOfferSummary(value.offer) || value.offer === null) &&
            (value.source === 'live-page' || value.source === 'page-source' || value.source === null) &&
            typeof value.scannedAt === 'number');
    }
    function getAsin(amazonUrl) {
        return amazonUrl.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})(?:[/?]|$)/i)?.[1]?.toUpperCase() ?? null;
    }
    function getCamelCamelCamelUrl(amazonUrl) {
        const asin = getAsin(amazonUrl);
        return asin === null ? null : `https://camelcamelcamel.com/product/${asin}`;
    }
    function setText(id, value) {
        const element = document.getElementById(id);
        if (element !== null) {
            element.textContent = value;
        }
    }
    function renderStatus(message, state) {
        const status = document.getElementById('status');
        if (!(status instanceof HTMLElement)) {
            return;
        }
        status.hidden = false;
        status.dataset.state = state;
        status.textContent = message;
    }
    function renderLinks(links) {
        const container = document.getElementById('links');
        if (!(container instanceof HTMLElement)) {
            return;
        }
        const fragment = document.createDocumentFragment();
        for (const link of links) {
            const row = link.href === null ? document.createElement('div') : document.createElement('a');
            const rank = document.createElement('span');
            const category = document.createElement('span');
            row.className = 'rank-row';
            row.setAttribute('role', 'listitem');
            if (row instanceof HTMLAnchorElement) {
                row.href = link.href ?? '';
                row.target = '_blank';
                row.rel = 'noopener noreferrer';
                row.title = `Open ${link.category} Best Sellers`;
            }
            rank.className = 'rank-value';
            rank.textContent = link.rank;
            category.className = 'rank-category';
            category.textContent = link.category;
            row.append(rank, category);
            if (row instanceof HTMLAnchorElement) {
                const arrow = document.createElement('span');
                arrow.className = 'row-arrow';
                arrow.setAttribute('aria-hidden', 'true');
                arrow.textContent = '↗';
                row.appendChild(arrow);
            }
            fragment.appendChild(row);
        }
        container.replaceChildren(fragment);
    }
    function clearRankResults() {
        const links = document.getElementById('links');
        links?.replaceChildren();
    }
    function clearAllResults() {
        clearRankResults();
        const signals = document.getElementById('signals');
        const reviewSummary = document.getElementById('review-summary');
        const offerWarnings = document.getElementById('offer-warnings');
        if (signals instanceof HTMLElement) {
            signals.hidden = true;
        }
        if (reviewSummary instanceof HTMLElement) {
            reviewSummary.hidden = true;
        }
        offerWarnings?.replaceChildren();
    }
    function isAmazonParty(value) {
        return /\bamazon(?:\.[a-z.]+)?\b/i.test(value);
    }
    function renderSignals(review, offer) {
        const reviewRow = document.getElementById('review-summary');
        const signals = document.getElementById('signals');
        const lowConfidence = document.getElementById('low-confidence');
        const offerWarnings = document.getElementById('offer-warnings');
        if (!(signals instanceof HTMLElement) ||
            !(reviewRow instanceof HTMLElement) ||
            !(lowConfidence instanceof HTMLElement) ||
            !(offerWarnings instanceof HTMLElement)) {
            return;
        }
        reviewRow.hidden = review === null;
        if (review !== null) {
            setText('review-rating', `${review.rating.toFixed(1)} ★`);
            setText('review-count', `(${review.ratingCount.toLocaleString()})`);
            reviewRow.title =
                `${review.rating.toFixed(1)} out of 5 from ` +
                    `${review.ratingCount.toLocaleString()} ` +
                    `${review.ratingCount === 1 ? 'rating' : 'ratings'}`;
            lowConfidence.hidden = review.ratingCount >= LOW_CONFIDENCE_RATING_COUNT;
            lowConfidence.title = `Fewer than ${LOW_CONFIDENCE_RATING_COUNT} ratings`;
        }
        const warningMessages = [];
        if (offer?.soldBy !== null && offer?.soldBy !== undefined && !isAmazonParty(offer.soldBy)) {
            warningMessages.push(`Sold by ${offer.soldBy}`);
        }
        if (offer?.shipsFrom !== null &&
            offer?.shipsFrom !== undefined &&
            !isAmazonParty(offer.shipsFrom)) {
            warningMessages.push(`Ships from ${offer.shipsFrom}`);
        }
        offerWarnings.replaceChildren();
        for (const message of warningMessages) {
            const warning = document.createElement('div');
            warning.className = 'signal-row offer-warning';
            warning.textContent = message;
            offerWarnings.appendChild(warning);
        }
        signals.hidden = warningMessages.length === 0;
    }
    function renderFooter(response) {
        const camelLink = document.getElementById('camel-link');
        if (camelLink instanceof HTMLAnchorElement) {
            const camelUrl = getCamelCamelCamelUrl(response.pageUrl);
            camelLink.hidden = camelUrl === null;
            if (camelUrl !== null) {
                camelLink.href = camelUrl;
            }
        }
    }
    function renderResponse(response) {
        const status = document.getElementById('status');
        renderFooter(response);
        if (!response.isAmazonProductPage) {
            clearAllResults();
            renderStatus('Open an Amazon product page to scan its rankings.', 'empty');
            return;
        }
        renderSignals(response.review, response.offer);
        if (response.links.length === 0) {
            clearRankResults();
            renderStatus('No Best Sellers Rank was exposed for this product.', 'empty');
            return;
        }
        if (status instanceof HTMLElement) {
            status.hidden = true;
        }
        renderLinks(response.links);
    }
    async function requestBsrData(tabId) {
        try {
            const response = await chrome.tabs.sendMessage(tabId, GET_BSR_DATA_REQUEST);
            return isGetBsrDataResponse(response) ? response : null;
        }
        catch {
            return null;
        }
    }
    async function scanActiveTab() {
        const refreshButton = document.getElementById('refresh-button');
        if (refreshButton instanceof HTMLButtonElement) {
            refreshButton.disabled = true;
            refreshButton.classList.add('is-scanning');
        }
        renderStatus('Scanning product details…', 'loading');
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        const response = activeTab?.id === undefined ? null : await requestBsrData(activeTab.id);
        if (refreshButton instanceof HTMLButtonElement) {
            refreshButton.disabled = false;
            refreshButton.classList.remove('is-scanning');
        }
        if (response === null) {
            clearAllResults();
            renderStatus('This page is not available to the extension.', 'error');
            return;
        }
        renderResponse(response);
    }
    document.addEventListener('DOMContentLoaded', () => {
        const refreshButton = document.getElementById('refresh-button');
        refreshButton?.addEventListener('click', () => {
            void scanActiveTab();
        });
        void scanActiveTab();
    });
})();
