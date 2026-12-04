import {
  Entity, PrimaryColumn, Column, Check,
  CreateDateColumn, UpdateDateColumn
} from "typeorm";

@Entity("payments")
@Check('"amountCents" >= 10 AND "amountCents" <= 5000000')
export class Payment {
  @Column({ type: "uuid", nullable: true })
  ownerId!: string | null;

  @PrimaryColumn("uuid")
  id!: string;
  @Column({ type: "varchar", length: 100, unique: true })
  idempotencyKey!: string;
  @Column({ type: "varchar", length: 64 })
  requestHash!: string;
  @Column({ type: "varchar", length: 128 })
  description!: string;
  @Column({ type: "integer" })
  amountCents!: number;
  @Column({ type: "varchar", length: 3, default: "BRL" })
  currency!: string;
  @Column({ type: "varchar", length: 30 })
  status!: string;
  @Column({ type: "varchar", length: 40, nullable: true })
  providerStatus!: string | null;
  @Column({ type: "varchar", length: 100, nullable: true, unique: true })
  providerTradeNo!: string | null;
  @Column({ type: "text", nullable: true })
  pixCode!: string | null;
  @Column({ type: "text", nullable: true })
  paymentUrl!: string | null;
  @Column({ type: "varchar", length: 100, nullable: true })
  lastErrorCode!: string | null;
  @Column({ type: "timestamptz", nullable: true })
  lastSyncedAt!: Date | null;
  @CreateDateColumn({ type: "timestamptz" })
  createdAt!: Date;
  @UpdateDateColumn({ type: "timestamptz" })
  updatedAt!: Date;
}