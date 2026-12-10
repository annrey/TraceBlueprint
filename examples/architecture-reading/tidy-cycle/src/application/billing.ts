import { submitOrder } from './place';

export function billOrder(id: string): string {
  return submitOrder(id);
}
