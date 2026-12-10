import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { OrderItem } from "./order-item.entity";
import { DeliveryType, OrderStatus, PaymentMethod } from "./order.enums";
import type { OrderKitItem } from "./order-kit";

@Entity("orders")
export class Order {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index({ unique: true })
  @Column({ type: "int", generated: "increment" })
  orderNumber!: number;

  @Index()
  @Column({ length: 100, default: "bishkek" })
  regionSlug!: string;

  @Column({ type: "varchar", length: 20, default: DeliveryType.DELIVERY })
  deliveryType!: DeliveryType;

  @Column()
  customerName!: string;

  @Column()
  phone!: string;

  @Column()
  address!: string;

  @Column({ type: "double precision", nullable: true })
  latitude!: number | null;

  @Column({ type: "double precision", nullable: true })
  longitude!: number | null;

  @Column({ default: "" })
  apartment!: string;

  @Column({ default: "" })
  entrance!: string;

  @Column({ default: "" })
  floor!: string;

  @Column({ default: "" })
  intercom!: string;

  @Column({ type: "text", default: "" })
  comment!: string;

  @Column({ type: "int", default: 1 })
  utensilsCount!: number;

  @Column({ default: false })
  noUtensils!: boolean;

  @Column({ type: "jsonb", default: () => "'[]'::jsonb" })
  kitItems!: OrderKitItem[];

  @Column({ type: "jsonb", default: () => "'[]'::jsonb" })
  includedKitItems!: OrderKitItem[];

  @Column({ type: "varchar", length: 30, default: PaymentMethod.CASH })
  paymentMethod!: PaymentMethod;

  @Index({ unique: true })
  @Column({ length: 120 })
  idempotencyKey!: string;

  @Column({ length: 64 })
  requestFingerprint!: string;

  @Column({ type: "int" })
  subtotal!: number;

  @Column({ type: "int" })
  total!: number;

  /** Part of the subtotal paid with referral bonuses; total is what the customer pays. */
  @Column({ type: "int", default: 0 })
  bonusPaid!: number;

  @Index()
  @Column({ type: "varchar", length: 30, default: OrderStatus.NEW })
  status!: OrderStatus;

  @Column({ type: "timestamp with time zone", nullable: true })
  adminConfirmedAt!: Date | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;

  @Index()
  @Column({ type: "timestamp with time zone", nullable: true })
  completedAt!: Date | null;

  @Index({ unique: true })
  @Column({ type: "varchar", length: 160, nullable: true })
  externalOrderId!: string | null;

  @Index()
  @Column({ type: "varchar", length: 160, nullable: true })
  posOrderId!: string | null;

  @Column({ type: "varchar", length: 80, nullable: true })
  posOrderNumber!: string | null;

  @Index()
  @Column({ type: "varchar", length: 40, nullable: true })
  posStatus!: string | null;

  @Column({ type: "varchar", length: 30, default: "pending" })
  posSyncStatus!: "pending" | "submitting" | "synced" | "pos_sync_failed";

  @Column({ type: "int", default: 0 })
  posItemsTotal!: number;

  @Column({ type: "int", default: 0 })
  posItemsReady!: number;

  @Column({ type: "int", default: 0 })
  posItemsRejected!: number;

  @Column({ type: "timestamp with time zone", nullable: true })
  posCreatedAt!: Date | null;

  @Column({ type: "timestamp with time zone", nullable: true })
  posUpdatedAt!: Date | null;

  @Column({ type: "timestamp with time zone", nullable: true })
  posLastSyncAt!: Date | null;

  @Column({ type: "int", default: 0 })
  posRetryCount!: number;

  @Column({ type: "timestamp with time zone", nullable: true })
  posNextRetryAt!: Date | null;

  @Column({ type: "text", default: "" })
  posLastError!: string;

  @OneToMany(() => OrderItem, (item) => item.order, { cascade: true })
  items!: OrderItem[];
}
