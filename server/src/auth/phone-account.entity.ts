import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from "typeorm";

@Entity("phone_accounts")
export class PhoneAccount {
  @PrimaryColumn({ type: "varchar", length: 20 })
  phone!: string;

  @Index()
  @Column({ type: "varchar", length: 64, nullable: true })
  sessionTokenHash!: string | null;

  @Column({ type: "timestamptz", nullable: true })
  sessionExpiresAt!: Date | null;

  @Column({ type: "int", default: 0 })
  naktaCoins!: number;

  // Referral bonuses are spent only on food and are changed through bonus_transactions.
  @Column({ type: "varchar", length: 16, nullable: true })
  referralCode!: string | null;

  @Column({ type: "varchar", length: 20, nullable: true })
  referredByPhone!: string | null;

  @Column({ type: "timestamptz", nullable: true })
  referredAt!: Date | null;

  @Column({ type: "int", default: 0 })
  bonusBalance!: number;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
