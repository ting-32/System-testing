import { IOrderRepository } from '../repositories/OrderRepository';
import { Order, OrderItem, Product } from '../../types';
import { PromiseQueue } from '../utils/PromiseQueue';

export class OrderService {
  private queue = new PromiseQueue();

  constructor(private orderRepo: IOrderRepository) {}

  private mapOrderToDto(order: Order, products: Product[]): Partial<Order> {
    const uploadItems = order.items.map(item => {
      const p = products.find(prod => prod.id === item.productId);
      const dto: OrderItem = { 
        productId: item.productId,
        productName: item.productName || p?.name || item.productId, 
        quantity: item.quantity, 
        unit: item.unit 
      };
      // 每個品項各自帶價格；沒有有效單價時留空，交由後端依價目表補上
      const unitPrice = Number(item.unitPrice);
      if (unitPrice > 0) {
        dto.unitPrice = unitPrice;
        if (typeof item.subtotal === 'number' && Number.isFinite(item.subtotal)) {
          dto.subtotal = Math.round(item.subtotal * 100) / 100;
        }
      }
      return dto;
    });
    return { ...order, items: uploadItems };
  }

  async saveOrder(
    action: 'createOrder' | 'updateOrderContent' | 'updateOrderStatus' | 'deleteOrder',
    order: Order,
    products: Product[],
    originalVersion?: number
  ): Promise<Order> {
    const doSave = async (versionToUse?: number): Promise<number | undefined> => {
        const payload = this.mapOrderToDto(order, products);
        
        let result: Order;
        switch (action) {
          case 'createOrder':
            result = await this.orderRepo.createOrder(payload);
            break;
          case 'updateOrderContent':
            result = await this.orderRepo.updateOrderContent(payload, versionToUse);
            break;
          case 'updateOrderStatus':
            result = await this.orderRepo.updateOrderStatus(payload, versionToUse);
            break;
          case 'deleteOrder':
            await this.orderRepo.deleteOrder(order.id, versionToUse);
            result = { ...order, version: undefined }; // return mock order on delete
            break;
        }
        
        // Return new version (not lastUpdated, we use version)
        return result.version !== undefined ? result.version : (action === 'deleteOrder' ? undefined : versionToUse);
    };

    const newVersion = await this.queue.enqueue<number | undefined>(
      order.id, 
      originalVersion, 
      (prevVersion) => doSave(prevVersion)
    );

    return { ...order, version: newVersion };
  }
}
