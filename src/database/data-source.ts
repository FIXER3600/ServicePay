import "reflect-metadata";
import { DataSource } from "typeorm";
import { env } from "../config/env";
import { Payment } from "../payments/payment.entity";

export const dataSource = new DataSource({
  type: "postgres",
  host: env.DB_HOST,
  port: env.DB_PORT,
  username: env.POSTGRES_USER,
  password: env.POSTGRES_PASSWORD,
  database: env.POSTGRES_DB,
  entities: [Payment],
  migrations: [__dirname + "/migrations/*.js"],
  synchronize: false,
  logging: false
});