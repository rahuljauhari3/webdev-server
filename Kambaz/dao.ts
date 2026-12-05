import {
  UserModel,
  CourseModel,
  ModuleModel,
  AssignmentModel,
  EnrollmentModel,
} from "./models";
import { HttpError } from "../http";
export async function requireUser(id: string) {
  const user = await UserModel.findById(id).lean();
  if (!user) throw new HttpError(404, "User not found");
  return user;
}
export async function requireCourse(id: string) {
  const course = await CourseModel.findById(id).lean();
  if (!course) throw new HttpError(404, "Course not found");
  return course;
}
export async function enroll(user: string, course: string) {
  await Promise.all([requireUser(user), requireCourse(course)]);
  return EnrollmentModel.findOneAndUpdate(
    { user, course },
    { $setOnInsert: { user, course } },
    { upsert: true, returnDocument: "after", runValidators: true },
  ).lean();
}
export async function coursesForUser(user: string) {
  const rows = await EnrollmentModel.find({ user }).lean();
  return CourseModel.find({ _id: { $in: rows.map((e) => e.course) } }).lean();
}
export async function usersForCourse(course: string) {
  await requireCourse(course);
  const rows = await EnrollmentModel.find({ course }).lean();
  return UserModel.find({ _id: { $in: rows.map((e) => e.user) } }).lean();
}
export async function deleteCourse(id: string) {
  await requireCourse(id);
  await Promise.all([
    ModuleModel.deleteMany({ course: id }),
    AssignmentModel.deleteMany({ course: id }),
    EnrollmentModel.deleteMany({ course: id }),
  ]);
  await CourseModel.deleteOne({ _id: id });
}
export async function deleteUser(id: string) {
  await requireUser(id);
  await EnrollmentModel.deleteMany({ user: id });
  await UserModel.deleteOne({ _id: id });
}
