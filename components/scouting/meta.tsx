import { Ban, CircleAlert, CircleCheck, CircleX, MoveRight, type LucideIcon } from 'lucide-react';
import type { PhaseId, RobotStatus } from '@/lib/scouting/types';

/**
 * Visual vocabulary shared by every scouting component. Status colors are
 * reserved for robot status and always ship with an icon and a label.
 */
export const STATUS_META: Record<RobotStatus, { label: string; short: string; icon: LucideIcon; bg: string; text: string; ring: string }> = {
  normal: { label: 'Normal', short: 'OK', icon: CircleCheck, bg: 'bg-status-good', text: 'text-white', ring: 'ring-status-good' },
  partial: { label: 'Partly broken', short: 'Part', icon: CircleAlert, bg: 'bg-status-warning', text: 'text-black', ring: 'ring-status-warning' },
  'drive-only': { label: 'Drive only', short: 'Drive', icon: MoveRight, bg: 'bg-status-serious', text: 'text-black', ring: 'ring-status-serious' },
  dead: { label: 'Died', short: 'Died', icon: CircleX, bg: 'bg-status-critical', text: 'text-white', ring: 'ring-status-critical' },
  'no-show': { label: 'No-show', short: 'None', icon: Ban, bg: 'bg-status-neutral', text: 'text-white', ring: 'ring-status-neutral' },
};

export const PHASE_META: Record<PhaseId, { bg: string; swatch: string }> = {
  auto: { bg: 'bg-phase-auto', swatch: 'var(--phase-auto)' },
  teleop: { bg: 'bg-phase-teleop', swatch: 'var(--phase-teleop)' },
  endgame: { bg: 'bg-phase-endgame', swatch: 'var(--phase-endgame)' },
};

/** Base classes for large, tablet-sized toggle buttons (≥ 44 px). */
export const toggleClass = (selected: boolean) =>
  [
    'min-h-11 rounded-lg border px-3 text-sm font-medium transition-colors select-none',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
    selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background hover:bg-muted active:bg-muted',
  ].join(' ');
