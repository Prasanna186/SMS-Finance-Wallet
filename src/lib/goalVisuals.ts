import {
  Bike, BriefcaseBusiness, Camera, Car, Gem, GraduationCap, HeartPulse, House, Laptop,
  Motorbike, Plane, ShieldCheck, Smartphone, Target, Watch, type LucideIcon,
} from 'lucide-react';
import type { SavingsGoalRecord } from '../../shared/types';

type GoalKind = SavingsGoalRecord['goalType'];
type GoalVisual = { kind: GoalKind; label: string; Icon: LucideIcon };

export const goalKinds: Record<GoalKind, GoalVisual> = {
  GENERAL: { kind: 'GENERAL', label: 'Custom', Icon: Target },
  EMERGENCY_FUND: { kind: 'EMERGENCY_FUND', label: 'Emergency fund', Icon: ShieldCheck },
  LAPTOP: { kind: 'LAPTOP', label: 'Laptop / tech', Icon: Laptop },
  VACATION: { kind: 'VACATION', label: 'Travel', Icon: Plane },
  VEHICLE: { kind: 'VEHICLE', label: 'Vehicle', Icon: Car },
  EDUCATION: { kind: 'EDUCATION', label: 'Education', Icon: GraduationCap },
  HOME: { kind: 'HOME', label: 'Home', Icon: House },
};

const suggestions: Array<{ match: RegExp; visual: GoalVisual }> = [
  { match: /\b(emergency|rainy day)\b/i, visual: goalKinds.EMERGENCY_FUND },
  { match: /\b(motorbike|motorcycle|scooter|scooty|bike)\b/i, visual: { kind: 'VEHICLE', label: 'Motorbike', Icon: Motorbike } },
  { match: /\b(bicycle|cycling|cycle)\b/i, visual: { kind: 'VEHICLE', label: 'Bicycle', Icon: Bike } },
  { match: /\b(car|suv|vehicle|truck|van)\b/i, visual: goalKinds.VEHICLE },
  { match: /\b(phone|iphone|smartphone|mobile)\b/i, visual: { kind: 'LAPTOP', label: 'Phone', Icon: Smartphone } },
  { match: /\b(camera|dslr)\b/i, visual: { kind: 'LAPTOP', label: 'Camera', Icon: Camera } },
  { match: /\b(laptop|macbook|computer|pc|tablet|tech)\b/i, visual: goalKinds.LAPTOP },
  { match: /\b(house|home|flat|apartment|property|down payment)\b/i, visual: goalKinds.HOME },
  { match: /\b(travel|vacation|holiday|trip|flight|tour)\b/i, visual: goalKinds.VACATION },
  { match: /\b(education|college|school|degree|university|course|fees)\b/i, visual: goalKinds.EDUCATION },
  { match: /\b(jewellery|jewelry|ring|diamond|gold)\b/i, visual: { kind: 'GENERAL', label: 'Jewellery', Icon: Gem } },
  { match: /\b(watch|smartwatch)\b/i, visual: { kind: 'GENERAL', label: 'Watch', Icon: Watch } },
  { match: /\b(health|medical|hospital|healthcare)\b/i, visual: { kind: 'GENERAL', label: 'Health', Icon: HeartPulse } },
  { match: /\b(business|career|startup)\b/i, visual: { kind: 'GENERAL', label: 'Business', Icon: BriefcaseBusiness } },
];

export function suggestGoalVisual(name: string): GoalVisual | undefined {
  return suggestions.find(({ match }) => match.test(name))?.visual;
}

export function goalVisualFor(name: string, kind: GoalKind, includeLegacyGeneral = false): GoalVisual {
  const suggested = suggestGoalVisual(name);
  return suggested && (suggested.kind === kind || (includeLegacyGeneral && kind === 'GENERAL'))
    ? suggested : goalKinds[kind] ?? goalKinds.GENERAL;
}
