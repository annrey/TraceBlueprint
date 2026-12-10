import { billOrder } from './billing';
import { placeOrder } from '../domain/order';

export function submitOrder(id: string): string {
  return billOrder(placeOrder(id));
}
