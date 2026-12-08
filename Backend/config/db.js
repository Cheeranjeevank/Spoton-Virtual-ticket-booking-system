import { Sequelize } from "sequelize";
import dotenv from "dotenv";

dotenv.config();

const connectionUrl = process.env.DATABASE_URL;
const useSsl = process.env.DB_SSL === "true";

const sequelize = connectionUrl
  ? new Sequelize(connectionUrl, {
      dialect: "postgres",
      logging: false,
      ...(useSsl ? { dialectOptions: { ssl: { require: true, rejectUnauthorized: false } } } : {})
    })
  : new Sequelize(
      process.env.DB_NAME || "spoton_db",
      process.env.DB_USER || "postgres",
      process.env.DB_PASSWORD ?? "",
      {
        host: process.env.DB_HOST || "localhost",
        port: Number(process.env.DB_PORT || 5432),
        dialect: "postgres",
        logging: false,
        ...(useSsl ? { dialectOptions: { ssl: { require: true, rejectUnauthorized: false } } } : {})
      }
    );

export default sequelize;