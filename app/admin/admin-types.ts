export type AdminSection =
  | "dashboard"
  | "staff"
  | "profile"
  | "cities"
  | "hours"
  | "modifiers"
  | "kits"
  | "orders"
  | "analytics"
  | "menu"
  | "categories"
  | "users"
  | "promotions"
  | "referrals"
  | "settings";

export type OrderStatus =
  | "new"
  | "confirmed"
  | "preparing"
  | "ready"
  | "delivering"
  | "completed"
  | "cancelled";

export type OrderModifier = {
  groupId?: string;
  groupTitle?: string;
  itemId: string;
  itemName: string;
  quantity: number;
  totalPrice: number;
  priceScope?: "per-product" | "per-line";
};

export type OrderKitItem = {
  id: string;
  name: string;
  quantity: number;
};

export type OrderItem = {
  id: number;
  productName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  modifierSnapshots?: OrderModifier[];
};

export type AdminOrder = {
  id: string;
  orderNumber: number;
  regionSlug: string;
  deliveryType: "delivery" | "pickup";
  customerName: string;
  phone: string;
  address: string;
  apartment: string;
  entrance: string;
  floor: string;
  intercom: string;
  comment: string;
  utensilsCount: number;
  noUtensils: boolean;
  kitItems?: OrderKitItem[];
  includedKitItems?: OrderKitItem[];
  paymentMethod: "cash" | "card" | "online";
  subtotal: number;
  bonusPaid?: number;
  total: number;
  status: OrderStatus;
  createdAt: string;
  updatedAt: string;
  posStatus?: string | null;
  posLastError?: string;
  items: OrderItem[];
};

export type OrdersResponse = {
  items: AdminOrder[];
  total: number;
  limit: number;
  offset: number;
  statusCounts: Partial<Record<OrderStatus, number>>;
};

export type Product = {
  id: number;
  name: string;
  slug: string;
  price: number;
  oldPrice: number | null;
  image: string;
  description: string;
  composition: string;
  isNew: boolean;
  modifierGroups: ModifierGroup[];
  kitItems: ProductKitItem[];
  available: boolean;
  sortOrder: number;
  weight: number;
  calories: number;
  protein: number;
  fat: number;
  carbs: number;
};

export type ProductKitItem = {
  id: string;
  quantity: number;
};

export type ModifierItem = {
  id: string;
  name: string;
  price: number;
  image: string;
  enabled?: boolean;
  maxQuantity?: number;
};

export type ModifierGroup = {
  id: string;
  title: string;
  selectionType: "single" | "multiple";
  presentation?: "rows" | "cards";
  required: boolean;
  minSelections?: number;
  maxSelections?: number;
  priceScope?: "per-product" | "per-line";
  items: ModifierItem[];
};

export type Category = {
  imageHidden?: boolean;
  fallbackImage?: string;
  id: number;
  title: string;
  slug: string;
  image: string;
  sortOrder: number;
  products: Product[];
};

export type Promotion = {
  id: number;
  title: string;
  image: string;
  cta: string;
  ctaUrl: string;
  enabled: boolean;
  sortOrder: number;
};

export type PickupLocation = {
  id: number;
  title: string;
  address: string;
  workingHours: string;
  latitude: number | null;
  longitude: number | null;
  yandexUrl: string;
  enabled: boolean;
  sortOrder: number;
};

export type DeliveryZonePoint = {
  latitude: number;
  longitude: number;
};

export type FreeKitItem = {
  id: string;
  name: string;
  image: string;
  defaultQuantity: number;
  enabled?: boolean;
};

export type Region = {
  id: number;
  slug: string;
  name: string;
  enabled: boolean;
  sortOrder: number;
  contactPhone: string;
  supportPhone: string;
  deliveryOpenTime: string;
  deliveryCloseTime: string;
  deliveryIs24Hours: boolean;
  deliveryWorkingDays: number[];
  freeDeliveryThreshold: number;
  deliveryFee: number;
  minimumOrderAmount: number;
  maximumOrderAmount: number;
  estimatedDeliveryMinutes: number;
  deliveryZone: DeliveryZonePoint[];
  freeKitItems: FreeKitItem[] | null;
  toppingProductIds: number[] | null;
  pickupLocations?: PickupLocation[];
};

export type Dashboard = {
  region: Region;
  menuRegionSlug: string;
  kitCatalog?: FreeKitItem[];
  promotionRegionSlug: string;
  categories: Category[];
  promotions: Promotion[];
};

export type Analytics = {
  orders: number;
  revenue: number;
  average: number;
  products: Array<{ name: string; count: number; revenue: number }>;
};

export type Customer = {
  phone: string;
  customerName: string;
  ordersCount: number;
  completedOrders: number;
  revenue: number;
  lastOrderAt: string;
};

export type CustomerOrderSummary = {
  id: string;
  orderNumber: number;
  total: number;
  status: OrderStatus;
  deliveryType: "delivery" | "pickup";
  paymentMethod: "cash" | "card" | "online";
  address: string;
  createdAt: string;
};

export type CustomerDetail = Customer & {
  regionSlug: string;
  orders: CustomerOrderSummary[];
  referral?: CustomerReferralSummary | null;
};

export type CustomerReferralSummary = {
  code: string | null;
  balance: number;
  referredByPhone: string | null;
  invited: number;
  ordered: number;
  rewarded: number;
  earned: number;
};

export type ReferralSettings = {
  enabled: boolean;
  referrerBonus: number;
  inviteeBonus: number;
  minOrderAmount: number;
  maxBonusPaymentPercent: number;
  updatedBy?: string;
  updatedAt?: string | null;
};

export type ReferralListItem = {
  phone: string;
  name: string;
  code: string | null;
  balance: number;
  invited: number;
  ordered: number;
  earned: number;
  lastInvitedAt: string | null;
};

export type ReferralSummary = {
  referrers: number;
  invited: number;
  ordered: number;
  issued: number;
  spent: number;
  outstanding: number;
};

export type ReferralInviteeStatus = "registered" | "pending" | "ordered" | "rewarded";

export type BonusTransaction = {
  id: string;
  type: "referral_reward" | "welcome_bonus" | "order_payment" | "order_refund" | "admin_adjustment";
  delta: number;
  balanceAfter: number;
  description: string;
  orderId: string | null;
  relatedPhone?: string | null;
  actorName?: string | null;
  createdAt: string;
};

export type ReferralDetail = {
  phone: string;
  name: string;
  code: string | null;
  balance: number;
  referredBy: { phone: string; name: string; code: string | null; at: string | null } | null;
  stats: { invited: number; ordered: number; rewarded: number; earned: number };
  invitees: Array<{ phone: string; name: string; referredAt: string | null; completedOrders: number; activeOrders: number; reward: number | null; status: ReferralInviteeStatus }>;
  history: BonusTransaction[];
};

export type AdminRequest = <T>(path: string, init?: RequestInit) => Promise<T>;
