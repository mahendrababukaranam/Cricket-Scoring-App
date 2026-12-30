'use client';

import React from 'react';
import type { ProcessedDelivery } from '@cricket/engine';

export function BallBadge({
  delivery,
  onClick,
  title,
}: {
  delivery: ProcessedDelivery;
  onClick?: () => void;
  title?: string;
}) {
  let cls = 'ball-dot';
  if (delivery.isWicket) cls = 'ball-wicket';
  else if (delivery.event.extraType === 'wide' || delivery.event.extraType === 'no_ball') cls = 'ball-extra';
  else if (delivery.event.extraType === 'bye' || delivery.event.extraType === 'leg_bye' || delivery.event.extraType === 'penalty') cls = 'ball-bye';
  else if (delivery.isSix) cls = 'ball-six';
  else if (delivery.isFour) cls = 'ball-four';
  else if (delivery.totalRuns > 0) cls = 'ball-run';

  const content = (
    <span
      className={`ball-chip ${cls}`}
      title={title ?? `Over ${delivery.overNumber}.${delivery.ballInOver} · ${delivery.totalRuns} run(s)${delivery.isFreeHit ? ' (Free Hit)' : ''}`}
    >
      {delivery.displayLabel}
    </span>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
      >
        {content}
      </button>
    );
  }
  return content;
}
