import "dotenv/config";
import mongoose from "mongoose";
export const connectionString = () =>
  process.env.DATABASE_CONNECTION_STRING || "mongodb://127.0.0.1:27017/kambaz";
export async function connectDatabase() {
  await mongoose.connect(connectionString(), {
    serverSelectionTimeoutMS: 10000,
  });
}
