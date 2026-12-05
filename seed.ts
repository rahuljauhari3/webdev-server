import mongoose from "mongoose";
import { connectDatabase } from "./database";
import { createDatabase } from "./Kambaz/Database";
import {
  UserModel,
  CourseModel,
  ModuleModel,
  AssignmentModel,
  EnrollmentModel,
} from "./Kambaz/models";
export async function seedDatabase() {
  const data = createDatabase();
  // Insert missing seed IDs only. Existing work and edits are never overwritten.
  for (const [model, rows] of [
    [UserModel, data.users],
    [CourseModel, data.courses],
    [ModuleModel, data.modules],
    [AssignmentModel, data.assignments],
    [EnrollmentModel, data.enrollments],
  ] as const) {
    for (const row of rows)
      await mongoose.connection
        .collection<{ _id: string }>(model.collection.name)
        .updateOne(
          { _id: row._id },
          { $setOnInsert: { ...row, ...("dob" in row ? { dob: null } : {}) } },
          { upsert: true },
        );
  }
  await Promise.all([UserModel.init(), EnrollmentModel.init()]);
}
if (process.argv[1]?.endsWith("seed.ts")) {
  try {
    await connectDatabase();
    await seedDatabase();
    console.log("Seed data inserted; existing documents preserved.");
  } finally {
    await mongoose.disconnect();
  }
}
