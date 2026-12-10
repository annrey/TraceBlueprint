import { bill } from '../billing/bill';

export function order(): string {
  return bill();
}
