import { MigrationInterface, QueryRunner } from "typeorm";

export class CreatePayments1796333847071 implements MigrationInterface {
    name = 'CreatePayments1796333847071'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "payments" ("id" uuid NOT NULL, "idempotencyKey" character varying(100) NOT NULL, "requestHash" character varying(64) NOT NULL, "description" character varying(128) NOT NULL, "amountCents" integer NOT NULL, "currency" character varying(3) NOT NULL DEFAULT 'BRL', "status" character varying(30) NOT NULL, "providerStatus" character varying(40), "providerTradeNo" character varying(100), "pixCode" text, "paymentUrl" text, "lastErrorCode" character varying(100), "lastSyncedAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_743b9fb1d2a059f2f7860418e4e" UNIQUE ("idempotencyKey"), CONSTRAINT "UQ_c91662a163b6925a7beb378f005" UNIQUE ("providerTradeNo"), CONSTRAINT "CHK_b7ee719ea03758c771187ed047" CHECK ("amountCents" >= 10 AND "amountCents" <= 5000000), CONSTRAINT "PK_197ab7af18c93fbb0c9b28b4a59" PRIMARY KEY ("id"))`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "payments"`);
    }

}
