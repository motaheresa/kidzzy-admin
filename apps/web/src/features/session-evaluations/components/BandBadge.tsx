import { Badge } from '@/components/ui';
import { formatNumber } from '@/lib/format';
import { BANDS } from '../lib/bands';
import type { SessionEvaluationBand } from '../types';

/** The score out of 100 and the band, as badges. */
export function ScoreBadges({ score, band }: { score: number; band: SessionEvaluationBand }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Badge variant="neutral" className="numeric">
        {formatNumber(score)}/100
      </Badge>
      <Badge variant={BANDS[band].variant}>{BANDS[band].label}</Badge>
    </span>
  );
}
