import mongoose, { Schema } from "mongoose";
import { randomUUID } from "node:crypto";
const id = { type: String, default: () => randomUUID() };
const text = { type: String, default: "" };
const reference = (ref: string) => ({
  type: String,
  ref,
  required: true,
  index: true,
});
export const UserModel = mongoose.model(
  "User",
  new Schema(
    {
      _id: id,
      username: { type: String, required: true, unique: true },
      password: { type: String, required: true, select: false },
      firstName: text,
      lastName: text,
      email: text,
      dob: Date,
      role: {
        type: String,
        enum: ["STUDENT", "FACULTY", "ADMIN", "USER", "TA"],
        default: "USER",
      },
      loginId: text,
      section: text,
      lastActivity: text,
      totalActivity: text,
    },
    { collection: "users", versionKey: false },
  ),
);
export const CourseModel = mongoose.model(
  "Course",
  new Schema(
    {
      _id: id,
      name: { type: String, required: true },
      description: text,
      image: { type: String, default: "/images/reactjs.jpg" },
      number: text,
      startDate: text,
      endDate: text,
    },
    { collection: "courses", versionKey: false },
  ),
);
export const ModuleModel = mongoose.model(
  "Module",
  new Schema(
    {
      _id: id,
      course: reference("Course"),
      name: { type: String, required: true },
      description: text,
      lessons: [{ _id: String, name: String, items: [String] }],
    },
    { collection: "modules", versionKey: false },
  ),
);
export const AssignmentModel = mongoose.model(
  "Assignment",
  new Schema(
    {
      _id: id,
      course: reference("Course"),
      title: { type: String, required: true },
      description: text,
      points: { type: Number, min: 0, default: 100 },
      dueDate: text,
      availableFrom: text,
      availableUntil: text,
      group: { type: String, default: "ASSIGNMENTS" },
      gradeAs: { type: String, default: "Percentage" },
      submissionType: { type: String, default: "Online" },
      entryOptions: { type: [String], default: ["Website URL"] },
      assignTo: { type: String, default: "Everyone" },
      notes: text,
    },
    { collection: "assignments", versionKey: false },
  ),
);
const enrollmentSchema = new Schema(
  { _id: id, user: reference("User"), course: reference("Course") },
  { collection: "enrollments", versionKey: false },
);
enrollmentSchema.index({ user: 1, course: 1 }, { unique: true });
export const EnrollmentModel = mongoose.model("Enrollment", enrollmentSchema);
export const TodoModel = mongoose.model(
  "Todo",
  new Schema(
    {
      _id: id,
      title: { type: String, required: true },
      description: text,
      completed: { type: Boolean, default: false },
    },
    { collection: "todos", versionKey: false },
  ),
);
