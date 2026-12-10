import { submitOrder } from '../application/place';

export function showOrder(): string {
  return submitOrder('order');
}
