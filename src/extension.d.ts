type BsrScanSource = 'live-page' | 'page-source';

interface BsrLink {
  rank: string;
  rankValue: number;
  category: string;
  href: string | null;
}

interface BsrReviewSummary {
  rating: number;
  ratingCount: number;
}

interface BsrOfferSummary {
  soldBy: string | null;
  shipsFrom: string | null;
}

interface GetBsrDataRequest {
  type: 'GET_BSR_DATA';
  refresh?: boolean;
}

interface UpdateBadgeRequest {
  type: 'UPDATE_BADGE';
  hasResults: boolean;
  lowestRank: number | null;
}

interface GetBsrDataResponse {
  isAmazonProductPage: boolean;
  pageUrl: string;
  links: BsrLink[];
  review: BsrReviewSummary | null;
  offer: BsrOfferSummary | null;
  source: BsrScanSource | null;
  scannedAt: number;
}

interface UpdateBadgeResponse {
  success: boolean;
}

interface BsrTabState {
  hasResults: boolean;
  url?: string;
  lowestRank: number | null;
}
