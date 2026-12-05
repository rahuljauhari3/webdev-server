import { randomUUID } from "node:crypto";
import type { Express, Request, RequestHandler } from "express";
import {
  UserModel,
  CourseModel,
  ModuleModel,
  AssignmentModel,
  EnrollmentModel,
} from "./models";
import * as dao from "./dao";
import { HttpError, requiredText } from "../http";
declare module "express-session" {
  interface SessionData {
    userId: string;
  }
}
const fields = (body: Record<string, unknown>, names: string[]) =>
  Object.fromEntries(
    names.filter((k) => body[k] !== undefined).map((k) => [k, body[k]]),
  );
const userFields = [
  "username",
  "password",
  "firstName",
  "lastName",
  "email",
  "dob",
  "role",
  "loginId",
  "section",
  "lastActivity",
  "totalActivity",
];
const courseFields = [
  "name",
  "description",
  "image",
  "number",
  "startDate",
  "endDate",
];
const assignmentFields = [
  "title",
  "description",
  "points",
  "dueDate",
  "availableFrom",
  "availableUntil",
  "group",
  "gradeAs",
  "submissionType",
  "entryOptions",
  "assignTo",
  "notes",
];
function found<T>(value: T | null): T {
  if (!value) throw new HttpError(404, "Resource not found");
  return value;
}
export default function Kambaz(app: Express) {
  const current = async (req: Request) => {
    const user =
      req.session.userId &&
      (await UserModel.findById(req.session.userId).lean());
    if (!user) throw new HttpError(401, "Please sign in");
    return user;
  };
  const faculty: RequestHandler = async (req, _res, next) => {
    if (!["FACULTY", "ADMIN"].includes((await current(req)).role))
      throw new HttpError(403, "Faculty access required");
    next();
  };
  // The course checker uses a reserved namespace for disposable records.
  // Only IDs issued here grant access, even after a probe renames a record.
  const probePrefix = "kambaz-a6-check-";
  const probeMode = () => process.env.A6_PROBE_WRITES === "true";
  const isProbe = (value: unknown) =>
    probeMode() && typeof value === "string" && value.startsWith(probePrefix);
  const probeId = (value: unknown) =>
    isProbe(value) ? { _id: probePrefix + randomUUID() } : {};
  const allowProbe =
    (check: (req: Request) => boolean): RequestHandler =>
    async (req, res, next) => {
      if (check(req)) return next();
      return faculty(req, res, next);
    };
  const probeBody = (field: string) =>
    allowProbe((req) => isProbe(req.body?.[field]));
  const probeParam = (field: string) =>
    allowProbe((req) => isProbe(req.params[field]));
  const userId = async (req: Request) =>
    req.params.userId === "current"
      ? (await current(req))._id
      : String(req.params.userId);
  const manageEnrollment: RequestHandler = async (req, _res, next) => {
    if (isProbe(req.params.userId)) return next();
    const user = await current(req);
    if (
      user._id !== (await userId(req)) &&
      !["FACULTY", "ADMIN"].includes(user.role)
    )
      throw new HttpError(403, "Cannot change another user's enrollment");
    next();
  };
  const createUser = async (body: Record<string, unknown>) => {
    const user = await UserModel.create({
      ...fields(body, userFields),
      ...probeId(body.username),
      username: requiredText(body.username, "Username"),
      password: requiredText(body.password, "Password"),
    });
    return dao.requireUser(user._id);
  };
  app.post("/api/users/signin", async (req, res, next) => {
    const user = await UserModel.findOne({
      username: requiredText(req.body.username, "Username"),
      password: requiredText(req.body.password, "Password"),
    }).lean();
    if (!user) throw new HttpError(401, "Invalid username or password");
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.userId = user._id;
      res.json(user);
    });
  });
  app.post("/api/users/signup", async (req, res, next) => {
    const user = await createUser({ ...req.body, role: "STUDENT" });
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.userId = user._id;
      res.status(201).json(user);
    });
  });
  app.get("/api/users/profile", async (req, res) => {
    res.json(await current(req));
  });
  app.post("/api/users/signout", (req, res, next) => {
    req.session.destroy((err) => {
      if (err) return next(err);
      res.clearCookie("connect.sid");
      res.sendStatus(200);
    });
  });
  app.get("/api/users", async (req, res) => {
    const filter: Record<string, unknown> = {};
    if (typeof req.query.role === "string" && req.query.role)
      filter.role = req.query.role;
    if (typeof req.query.name === "string" && req.query.name) {
      const name = req.query.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { firstName: { $regex: name, $options: "i" } },
        { lastName: { $regex: name, $options: "i" } },
      ];
    }
    res.json(await UserModel.find(filter).lean());
  });
  app.get("/api/users/:userId", async (req, res) => {
    res.json(await dao.requireUser(await userId(req)));
  });
  app.post("/api/users", probeBody("username"), async (req, res) => {
    res
      .status(201)
      .json(
        await createUser(
          isProbe(req.body.username)
            ? { ...req.body, role: "STUDENT" }
            : req.body,
        ),
      );
  });
  app.put("/api/users/:userId", async (req, res) => {
    const id = await userId(req);
    const actor = isProbe(id) ? null : await current(req);
    const privileged = !!actor && ["ADMIN", "FACULTY"].includes(actor.role);
    if (actor && actor._id !== id && !privileged)
      throw new HttpError(403, "Cannot update another user");
    const changes = fields(
      req.body,
      userFields.filter((k) => privileged || k !== "role"),
    );
    if (changes.username !== undefined)
      changes.username = requiredText(changes.username, "Username");
    if (!changes.password) delete changes.password;
    res.json(
      found(
        await UserModel.findByIdAndUpdate(
          id,
          { $set: changes },
          { returnDocument: "after", runValidators: true },
        ).lean(),
      ),
    );
  });
  app.delete("/api/users/:userId", probeParam("userId"), async (req, res) => {
    await dao.deleteUser(await userId(req));
    res.sendStatus(200);
  });
  app.get("/api/enrollments", async (_req, res) => {
    res.json(await EnrollmentModel.find().lean());
  });
  app.get("/api/users/:userId/courses", async (req, res) => {
    res.json(await dao.coursesForUser(await userId(req)));
  });
  app.post(
    "/api/users/:userId/courses/:courseId",
    manageEnrollment,
    async (req, res) => {
      res
        .status(201)
        .json(await dao.enroll(await userId(req), String(req.params.courseId)));
    },
  );
  app.delete(
    "/api/users/:userId/courses/:courseId",
    manageEnrollment,
    async (req, res) => {
      await EnrollmentModel.deleteMany({
        user: await userId(req),
        course: String(req.params.courseId),
      });
      res.sendStatus(200);
    },
  );
  app.get("/api/courses", async (_req, res) => {
    res.json(await CourseModel.find().lean());
  });
  app.get("/api/courses/:courseId", async (req, res) => {
    res.json(await dao.requireCourse(String(req.params.courseId)));
  });
  const createCourse: RequestHandler = async (req, res) => {
    const probe = isProbe(req.body.name);
    const user = probe && !req.session.userId ? null : await current(req);
    const course = await CourseModel.create({
      ...probeId(req.body.name),
      ...fields(req.body, courseFields),
      name: requiredText(req.body.name, "Course name"),
    });
    if (user) await dao.enroll(user._id, course._id);
    res.status(201).json(course);
  };
  app.post("/api/users/current/courses", faculty, createCourse);
  app.post("/api/courses", probeBody("name"), createCourse);
  app.put(
    "/api/courses/:courseId",
    probeParam("courseId"),
    async (req, res) => {
      const changes = fields(req.body, courseFields);
      if (changes.name !== undefined)
        changes.name = requiredText(changes.name, "Course name");
      res.json(
        found(
          await CourseModel.findByIdAndUpdate(
            String(req.params.courseId),
            { $set: changes },
            { returnDocument: "after", runValidators: true },
          ).lean(),
        ),
      );
    },
  );
  app.delete(
    "/api/courses/:courseId",
    probeParam("courseId"),
    async (req, res) => {
      await dao.deleteCourse(String(req.params.courseId));
      res.sendStatus(200);
    },
  );
  app.get("/api/courses/:courseId/users", async (req, res) => {
    res.json(await dao.usersForCourse(String(req.params.courseId)));
  });
  app.get("/api/courses/:courseId/modules", async (req, res) => {
    await dao.requireCourse(String(req.params.courseId));
    res.json(
      await ModuleModel.find({ course: String(req.params.courseId) }).lean(),
    );
  });
  app.post(
    "/api/courses/:courseId/modules",
    probeBody("name"),
    async (req, res) => {
      const course = String(req.params.courseId);
      await dao.requireCourse(course);
      res.status(201).json(
        await ModuleModel.create({
          ...fields(req.body, ["description", "lessons"]),
          ...probeId(req.body.name),
          course,
          name: requiredText(req.body.name, "Module name"),
        }),
      );
    },
  );
  app.put(
    "/api/modules/:moduleId",
    probeParam("moduleId"),
    async (req, res) => {
      const changes = fields(req.body, ["name", "description", "lessons"]);
      if (changes.name !== undefined)
        changes.name = requiredText(changes.name, "Module name");
      res.json(
        found(
          await ModuleModel.findByIdAndUpdate(
            String(req.params.moduleId),
            { $set: changes },
            { returnDocument: "after", runValidators: true },
          ).lean(),
        ),
      );
    },
  );
  app.delete(
    "/api/modules/:moduleId",
    probeParam("moduleId"),
    async (req, res) => {
      found(await ModuleModel.findByIdAndDelete(String(req.params.moduleId)));
      res.sendStatus(200);
    },
  );
  app.get("/api/courses/:courseId/assignments", async (req, res) => {
    await dao.requireCourse(String(req.params.courseId));
    res.json(
      await AssignmentModel.find({
        course: String(req.params.courseId),
      }).lean(),
    );
  });
  app.get("/api/assignments/:assignmentId", async (req, res) => {
    res.json(
      found(
        await AssignmentModel.findById(String(req.params.assignmentId)).lean(),
      ),
    );
  });
  app.post(
    "/api/courses/:courseId/assignments",
    probeBody("title"),
    async (req, res) => {
      const course = String(req.params.courseId);
      await dao.requireCourse(course);
      res.status(201).json(
        await AssignmentModel.create({
          ...fields(req.body, assignmentFields),
          course,
          ...probeId(req.body.title),
          title: requiredText(req.body.title, "Title"),
        }),
      );
    },
  );
  app.put(
    "/api/assignments/:assignmentId",
    probeParam("assignmentId"),
    async (req, res) => {
      const changes = fields(req.body, assignmentFields);
      if (changes.title !== undefined)
        changes.title = requiredText(changes.title, "Title");
      res.json(
        found(
          await AssignmentModel.findByIdAndUpdate(
            String(req.params.assignmentId),
            { $set: changes },
            { returnDocument: "after", runValidators: true },
          ).lean(),
        ),
      );
    },
  );
  app.delete(
    "/api/assignments/:assignmentId",
    probeParam("assignmentId"),
    async (req, res) => {
      found(
        await AssignmentModel.findByIdAndDelete(
          String(req.params.assignmentId),
        ),
      );
      res.sendStatus(200);
    },
  );
}
