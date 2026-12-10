import React from 'react';
import { placeOrder } from '../domain/order';
import type { OrderId } from '../domain/order';
// import { submitOrder } from '../application/place';

export const folderClaim = 'boundary-held';

export function showOrder(id: OrderId): string {
  return placeOrder(id);
}

void React;
