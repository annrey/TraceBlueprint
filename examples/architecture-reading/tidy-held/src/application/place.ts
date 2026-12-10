import { placeOrder } from '../domain/order';

export function submitOrder(id: string): string {
  return placeOrder(id);
}
