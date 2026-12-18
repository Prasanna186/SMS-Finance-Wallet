export const CARD_NETWORKS = ['Visa', 'Mastercard', 'RuPay', 'Amex', 'Discover', 'Diners Club', 'JCB', 'UnionPay', 'Maestro', 'Other'] as const;
export type CardNetwork = typeof CARD_NETWORKS[number];
export function isCardNetwork(value: unknown): value is CardNetwork {
  return typeof value === 'string' && (CARD_NETWORKS as readonly string[]).includes(value);
}
