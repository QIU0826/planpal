import fs from 'fs';
import path from 'path';
import { PlaceOrderInput, PlaceOrderOutput } from '../types';

interface OrderItemDef {
  name: string;
  base_price: number;
  delivery_time_minutes: number;
}

interface OrderShop {
  name: string;
  items: OrderItemDef[];
}

interface OrderData {
  shops: Record<string, OrderShop>;
  default_item: { base_price: number; delivery_time_minutes: number };
}

let orderData: OrderData | null = null;

function loadOrderData(): OrderData {
  if (!orderData) {
    orderData = JSON.parse(
      fs.readFileSync(path.join(__dirname, 'mock-data', 'orders.json'), 'utf-8')
    ) as OrderData;
  }
  return orderData;
}

let orderIdCounter = 5000;

export function placeOrder(input: PlaceOrderInput): PlaceOrderOutput {
  const data = loadOrderData();
  const shop = input.poi_id ? data.shops[input.poi_id] : null;

  let totalPrice = 0;
  const itemSummaries: string[] = [];

  for (const item of input.items) {
    const shopItem = shop?.items?.find((i) => i.name === item.name);
    const unitPrice = shopItem?.base_price || data.default_item.base_price;
    totalPrice += unitPrice * item.quantity;
    itemSummaries.push(`${item.name}×${item.quantity}`);
  }

  // Estimate delivery time from shop data
  const maxDeliveryTime = Math.max(
    ...input.items.map((item) => {
      const shopItem = shop?.items?.find((i) => i.name === item.name);
      return shopItem?.delivery_time_minutes || data.default_item.delivery_time_minutes;
    })
  );

  orderIdCounter++;
  const orderId = `ORD-${orderIdCounter}`;

  return {
    success: true,
    order_id: orderId,
    estimated_delivery_time: input.delivery_time || `约${maxDeliveryTime}分钟`,
    total_price: totalPrice,
    items_summary: itemSummaries.join('、'),
  };
}
