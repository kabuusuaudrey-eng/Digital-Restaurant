export type OrderStatus = 'pending' | 'preparing' | 'ready' | 'served' | 'completed' | 'cancelled' | 'issue';

export interface MenuItem {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
  image: string;
  available: boolean;
  popular?: boolean;
  dept: 'Kitchen' | 'Grill' | 'Bar';
}

export interface OrderItem {
  menuItemId: string;
  name: string;
  price: number;
  quantity: number;
  status?: 'ok' | 'missing';
  course: 'Starter' | 'Main' | 'Dessert';
  priority: 'Normal' | 'Urgent' | 'VIP';
  modifiers?: string;
  note?: string;
  dept: 'Kitchen' | 'Grill' | 'Bar';
}

export interface Order {
  id: string;
  kotNumber: string;
  items: OrderItem[];
  total: number;
  status: OrderStatus;
  paymentStatus?: 'unpaid' | 'paid';
  paymentMethod?: 'cash' | 'card' | 'mobile_money' | 'virtual' | 'unspecified';
  tableNumber: string;
  createdAt: any; // Firebase Timestamp
  customerName?: string;
  phone?: string;
  location?: string;
  orderType: 'Dine-in' | 'Delivery' | 'Pickup';
  waiterId?: string;
  waiterName?: string;
  kitchenNotes?: string;
  isOnlineOrder?: boolean;
  isDeleted?: boolean;
  deletedAt?: any;
  lastEdit?: any; 
}

export interface InventoryItem {
  id?: string;
  name: string;
  quantity: number;
  unit: string;
  threshold: number;
  lastRestockedAt: any;
}

export interface Admin {
  id?: string;
  email: string;
  name: string;
  grantedAt?: any;
  role: 'owner' | 'admin';
  isApproved: boolean;
}

export interface AuditLog {
  id?: string;
  action: string;
  entityId: string;
  entityType: string;
  performerId: string;
  performerName: string;
  details: string;
  timestamp: any;
}

export interface Attendance {
  id?: string;
  userId: string;
  userName: string;
  loginAt: any;
  logoutAt?: any;
  status: 'active' | 'ended';
}

export interface Category {
  id: string;
  name: string;
  iconName: string;
}
