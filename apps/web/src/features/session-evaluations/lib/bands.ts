import type { SessionEvaluationBand } from '../types';

type BadgeVariant = 'success' | 'info' | 'warning' | 'danger';

/** The Arabic name and the badge colour (token variants) of each band. */
export const BANDS: Record<SessionEvaluationBand, { label: string; variant: BadgeVariant }> = {
  excellent: { label: 'ممتاز', variant: 'success' },
  good: { label: 'كويس', variant: 'info' },
  needs_follow_up: { label: 'محتاج متابعة', variant: 'warning' },
  needs_review: { label: 'محتاج مراجعة', variant: 'danger' },
};

export const BAND_VALUES = Object.keys(BANDS) as SessionEvaluationBand[];
