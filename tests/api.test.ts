import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../app";
import type { Server } from "node:http";
import mongoose from "mongoose";
import MongoStore from "connect-mongo";
import { MongoMemoryServer } from "mongodb-memory-server";
import { seedDatabase } from "../seed";
let mongo: MongoMemoryServer;
let store: MongoStore;
async function startServer() {
  store = MongoStore.create({
    mongoUrl: process.env.DATABASE_CONNECTION_STRING!,
  });
  server = createApp(store).listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Missing address");
  base = `http://127.0.0.1:${address.port}`;
}
async function stopServer() {
  if (server)
    await new Promise<void>((resolve, reject) =>
      server.close((e) => (e ? reject(e) : resolve())),
    );
  if (store) await store.close();
}

let server: Server;
let base: string;
before(async () => {
  mongo = await MongoMemoryServer.create();
  process.env.DATABASE_CONNECTION_STRING = mongo.getUri("kambaz_test");
  process.env.SESSION_SECRET = "isolated-test-session-secret";
  await mongoose.connect(process.env.DATABASE_CONNECTION_STRING);
  await seedDatabase();
  await startServer();
});
after(async () => {
  await stopServer();
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
});
async function request(
  path: string,
  method = "GET",
  body?: unknown,
  cookie?: string,
) {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return {
    status: response.status,
    data,
    cookie: response.headers.get("set-cookie")?.split(";")[0],
    headers: response.headers,
  };
}
async function signin(username: string) {
  const r = await request("/api/users/signin", "POST", {
    username,
    password: "123",
  });
  assert.equal(r.status, 200);
  assert.ok(r.cookie);
  return r.cookie;
}
test("lab arithmetic handles path/query operations and rejects invalid input", async () => {
  assert.equal((await request("/lab5/welcome")).data, "Welcome to Lab 5");
  for (const [op, result] of [
    ["add", 42],
    ["subtract", -18],
    ["multiply", 360],
    ["divide", 0.4],
  ] as const) {
    assert.equal(Number((await request(`/lab5/${op}/12/30`)).data), result);
    assert.equal(
      Number(
        (await request(`/lab5/calculator?operation=${op}&a=12&b=30`)).data,
      ),
      result,
    );
  }
  for (const path of [
    "/lab5/add/bad/1",
    "/lab5/divide/1/0",
    "/lab5/calculator?operation=add&a=2",
    "/lab5/calculator?operation=bad&a=2&b=4",
  ]) {
    assert.equal((await request(path)).status, 400);
  }
});
test("assignment and module object edits persist across reads", async () => {
  assert.equal(
    (await request("/lab5/assignment")).data.title,
    "NodeJS Assignment",
  );
  await request("/lab5/assignment/title/Updated%20%26%20tested");
  assert.equal(
    (await request("/lab5/assignment/title")).data,
    "Updated & tested",
  );
  await request("/lab5/assignment/score/87");
  await request("/lab5/assignment/completed/true");
  const a = (await request("/lab5/assignment")).data;
  assert.equal(a.score, 87);
  assert.equal(a.completed, true);
  await request("/lab5/module/name/HTTP");
  await request("/lab5/module/description/Server%20APIs");
  assert.equal((await request("/lab5/module/name")).data, "HTTP");
  assert.equal((await request("/lab5/module")).data.description, "Server APIs");
});
test("todo CRUD supports legacy links, JSON verbs, filters, immutable IDs, and 404s", async () => {
  const initial = (await request("/lab5/todos")).data;
  assert.equal(initial.length, 4);
  assert.ok(
    (await request("/lab5/todos?completed=true")).data.every(
      (t: { completed: boolean }) => t.completed,
    ),
  );
  const created = await request("/lab5/todos", "POST", {
    title: "A & B",
    completed: false,
    description: "Details",
  });
  assert.equal(created.status, 201);
  const id = created.data.id;
  await request(`/lab5/todos/${id}`, "PUT", {
    id: 999,
    title: "Saved",
    completed: true,
  });
  assert.equal((await request(`/lab5/todos/${id}`)).data.title, "Saved");
  await request(`/lab5/todos/${id}/description/Changed`);
  await request(`/lab5/todos/${id}/completed/false`);
  assert.equal(
    (await request(`/lab5/todos/${id}`)).data.description,
    "Changed",
  );
  assert.equal((await request(`/lab5/todos/${id}`, "DELETE")).status, 200);
  assert.equal((await request(`/lab5/todos/${id}`, "DELETE")).status, 404);
  assert.equal(
    (await request(`/lab5/todos/${id}`, "PUT", { title: "missing" })).status,
    404,
  );
  assert.equal((await request("/lab5/todos/-1/delete")).status, 404);
  assert.equal((await request("/lab5/todos")).data.length, 4);
  const all = (await request("/lab5/todos/create")).data;
  assert.equal(all.length, 5);
  await request(`/lab5/todos/${all.at(-1).id}/delete`);
});
test("session auth stays isolated, survives requests, and clears on signout", async () => {
  assert.equal((await request("/api/users/profile")).status, 401);
  assert.equal(
    (
      await request("/api/users/signin", "POST", {
        username: "rahul",
        password: "bad",
      })
    ).status,
    401,
  );
  const a = await signin("rahul"),
    b = await signin("alex");
  assert.equal(
    (await request("/api/users/profile", "GET", undefined, a)).data.username,
    "rahul",
  );
  assert.equal(
    (await request("/api/users/profile", "GET", undefined, b)).data.username,
    "alex",
  );
  assert.ok(
    !(await request("/api/users/profile", "GET", undefined, a)).data.password,
  );
  await request("/api/users/U1", "PUT", { firstName: "Rahul Updated" }, a);
  assert.equal(
    (await request("/api/users/profile", "GET", undefined, a)).data.firstName,
    "Rahul Updated",
  );
  const signed = await request("/api/users/signup", "POST", {
    username: "newstudent",
    password: "test",
    role: "ADMIN",
  });
  assert.equal(signed.status, 201);
  assert.equal(signed.data.role, "STUDENT");
  assert.equal(
    (
      await request("/api/users/signup", "POST", {
        username: "newstudent",
        password: "test",
      })
    ).status,
    409,
  );
  await request("/api/users/signout", "POST", undefined, a);
  assert.equal(
    (await request("/api/users/profile", "GET", undefined, a)).status,
    401,
  );
  assert.equal(
    (await request("/api/users/profile", "GET", undefined, b)).status,
    200,
  );
});
test("public course/module reads are correctly scoped", async () => {
  const courses = (await request("/api/courses")).data;
  assert.ok(courses.length >= 3);
  for (const c of courses) {
    assert.ok(c._id && c.name);
  }
  const a = (await request(`/api/courses/${courses[0]._id}/modules`)).data,
    b = (await request(`/api/courses/${courses[1]._id}/modules`)).data;
  assert.ok(a.length && b.length);
  assert.ok(a.every((m: { course: string }) => m.course === courses[0]._id));
  assert.notDeepEqual(a, b);
});
test("faculty CRUD, student enrollments, and course deletion cascade", async () => {
  const faculty = await signin("faculty"),
    student = await signin("sam");
  assert.equal(
    (await request("/api/courses", "POST", { name: "Forbidden" }, student))
      .status,
    403,
  );
  const created = await request(
    "/api/users/current/courses",
    "POST",
    { name: "Test course", description: "New" },
    faculty,
  );
  assert.equal(created.status, 201);
  const cid = created.data._id;
  assert.ok(
    (
      await request("/api/users/current/courses", "GET", undefined, faculty)
    ).data.some((c: { _id: string }) => c._id === cid),
  );
  await request(
    `/api/courses/${cid}`,
    "PUT",
    { name: "Updated course" },
    faculty,
  );
  assert.equal(
    (await request(`/api/courses/${cid}`)).data.name,
    "Updated course",
  );
  const module = (
    await request(
      `/api/courses/${cid}/modules`,
      "POST",
      { name: "Test module" },
      faculty,
    )
  ).data;
  await request(
    `/api/modules/${module._id}`,
    "PUT",
    { name: "Updated module" },
    faculty,
  );
  assert.equal(
    (await request(`/api/courses/${cid}/modules`)).data[0].name,
    "Updated module",
  );
  const assignment = (
    await request(
      `/api/courses/${cid}/assignments`,
      "POST",
      { title: "Test assignment", points: 10 },
      faculty,
    )
  ).data;
  await request(
    `/api/assignments/${assignment._id}`,
    "PUT",
    { title: "Updated assignment", points: 20 },
    faculty,
  );
  assert.equal(
    (await request(`/api/courses/${cid}/assignments`)).data[0].points,
    20,
  );
  await request(`/api/users/current/courses/${cid}`, "POST", {}, student);
  assert.ok(
    (
      await request("/api/users/current/courses", "GET", undefined, student)
    ).data.some((c: { _id: string }) => c._id === cid),
  );
  await request(
    `/api/users/current/courses/${cid}`,
    "DELETE",
    undefined,
    student,
  );
  assert.ok(
    !(
      await request("/api/users/current/courses", "GET", undefined, student)
    ).data.some((c: { _id: string }) => c._id === cid),
  );
  await request(`/api/courses/${cid}`, "DELETE", undefined, faculty);
  assert.equal((await request(`/api/courses/${cid}`)).status, 404);
  assert.equal(
    (await request(`/api/assignments/${assignment._id}`)).status,
    404,
  );
  assert.equal(
    (await request(`/api/modules/${module._id}`, "DELETE", undefined, faculty))
      .status,
    404,
  );
  assert.ok(
    !(await request("/api/enrollments")).data.some(
      (e: { course: string }) => e.course === cid,
    ),
  );
});
test("CORS permits the configured client with credentials", async () => {
  const r = await fetch(base + "/api/courses", {
    headers: { Origin: "http://localhost:3000" },
  });
  assert.equal(
    r.headers.get("access-control-allow-origin"),
    "http://localhost:3000",
  );
  assert.equal(r.headers.get("access-control-allow-credentials"), "true");
  const blocked = await fetch(base + "/api/courses", {
    headers: { Origin: "https://untrusted.example" },
  });
  assert.equal(blocked.headers.get("access-control-allow-origin"), null);
});

test("Lab 6 reports Mongo and persists todo CRUD with completed filters", async () => {
  const status = (await request("/lab6/status")).data;
  assert.equal(status.mongo, true);
  assert.match(status.note, /configured/);
  const created = await request("/lab6/todos", "POST", {
    title: "kambaz-a6-check-todo",
  });
  assert.equal(created.status, 201);
  const id = created.data._id;
  assert.equal(
    (await request(`/lab6/todos/${id}`)).data.title,
    "kambaz-a6-check-todo",
  );
  await request(`/lab6/todos/${id}`, "PUT", {
    title: "Updated todo",
    completed: true,
    _id: "wrong",
  });
  assert.equal((await request(`/lab6/todos/${id}`)).data._id, id);
  assert.ok(
    (await request("/lab6/todos?completed=true")).data.some(
      (t: { _id: string }) => t._id === id,
    ),
  );
  assert.ok(
    !(await request("/lab6/todos?completed=false")).data.some(
      (t: { _id: string }) => t._id === id,
    ),
  );
  assert.equal((await request("/lab6/todos?completed=invalid")).status, 400);
  assert.equal((await request(`/lab6/todos/${id}`, "DELETE")).status, 200);
  assert.equal((await request(`/lab6/todos/${id}`)).status, 404);
});
test("users support ID/role/literal name queries, edits, unique usernames and enrollment cleanup", async () => {
  const faculty = await signin("faculty");
  const created = await request(
    "/api/users",
    "POST",
    {
      username: "a6-user",
      password: "test",
      firstName: "Literal.*",
      lastName: "Query",
      role: "TA",
    },
    faculty,
  );
  assert.equal(created.status, 201);
  const id = created.data._id;
  assert.ok(!("password" in created.data));
  assert.equal((await request(`/api/users/${id}`)).data.role, "TA");
  assert.ok(
    (await request("/api/users?role=TA")).data.every(
      (u: { role: string }) => u.role === "TA",
    ),
  );
  assert.equal((await request("/api/users?name=literal.*")).data.length, 1);
  assert.equal((await request("/api/users?name=%5B")).data.length, 0);
  assert.equal(
    (
      await request(
        "/api/users",
        "POST",
        { username: "a6-user", password: "test" },
        faculty,
      )
    ).status,
    409,
  );
  await request(
    `/api/users/${id}`,
    "PUT",
    { firstName: "Edited", email: "edited@example.com", role: "STUDENT" },
    faculty,
  );
  assert.equal((await request(`/api/users/${id}`)).data.firstName, "Edited");
  const cid = (await request("/api/courses")).data[0]._id;
  await Promise.all([
    request(`/api/users/${id}/courses/${cid}`, "POST", {}, faculty),
    request(`/api/users/${id}/courses/${cid}`, "POST", {}, faculty),
  ]);
  assert.equal(
    (await request(`/api/courses/${cid}/users`)).data.filter(
      (u: { _id: string }) => u._id === id,
    ).length,
    1,
  );
  await request(
    `/api/users/${id}/courses/${cid}`,
    "DELETE",
    undefined,
    faculty,
  );
  assert.ok(
    !(await request(`/api/courses/${cid}/users`)).data.some(
      (u: { _id: string }) => u._id === id,
    ),
  );
  await request(`/api/users/${id}/courses/${cid}`, "POST", {}, faculty);
  await request(`/api/users/${id}`, "DELETE", undefined, faculty);
  assert.equal((await request(`/api/users/${id}`)).status, 404);
  assert.ok(
    !(await request("/api/enrollments")).data.some(
      (e: { user: string }) => e.user === id,
    ),
  );
});
test("records and sessions survive app restart and Mongo reconnect; seed preserves edits", async () => {
  const faculty = await signin("faculty");
  const course = (
    await request("/api/courses", "POST", { name: "Restart course" }, faculty)
  ).data;
  const module = (
    await request(
      `/api/courses/${course._id}/modules`,
      "POST",
      { name: "Restart module" },
      faculty,
    )
  ).data;
  const assignment = (
    await request(
      `/api/courses/${course._id}/assignments`,
      "POST",
      { title: "Restart assignment", points: 25 },
      faculty,
    )
  ).data;
  const todo = (await request("/lab6/todos", "POST", { title: "Restart todo" }))
    .data;
  await request(
    "/api/users/U4",
    "PUT",
    { firstName: "Persistent faculty" },
    faculty,
  );
  await stopServer();
  await mongoose.disconnect();
  await mongoose.connect(process.env.DATABASE_CONNECTION_STRING!);
  await seedDatabase();
  await startServer();
  assert.equal(
    (await request("/api/users/profile", "GET", undefined, faculty)).data
      .firstName,
    "Persistent faculty",
  );
  assert.equal(
    (await request(`/api/courses/${course._id}`)).data.name,
    "Restart course",
  );
  assert.equal(
    (await request(`/api/courses/${course._id}/modules`)).data[0]._id,
    module._id,
  );
  assert.equal(
    (await request(`/api/assignments/${assignment._id}`)).data.points,
    25,
  );
  assert.equal(
    (await request(`/lab6/todos/${todo._id}`)).data.title,
    "Restart todo",
  );
  assert.ok(
    (await request(`/api/courses/${course._id}/users`)).data.some(
      (u: { _id: string }) => u._id === "U4",
    ),
  );
  await request(`/api/modules/${module._id}`, "DELETE", undefined, faculty);
  assert.equal(
    (await request(`/api/courses/${course._id}/modules`)).data.length,
    0,
  );
  await request(
    `/api/assignments/${assignment._id}`,
    "DELETE",
    undefined,
    faculty,
  );
  assert.equal(
    (await request(`/api/courses/${course._id}/assignments`)).data.length,
    0,
  );
  await request(`/api/courses/${course._id}`, "DELETE", undefined, faculty);
  await request(`/lab6/todos/${todo._id}`, "DELETE");
});

test("opt-in A6 checks write only disposable records and cannot grant roles", async () => {
  process.env.A6_PROBE_WRITES = "true";
  try {
    const name = "kambaz-a6-check-integration";
    assert.equal(
      (await request("/api/courses", "POST", { name: "Ordinary" })).status,
      401,
    );
    const course = await request("/api/courses", "POST", { name });
    assert.equal(course.status, 201);
    const url = `/api/courses/${course.data._id}`;
    assert.equal((await request(url, "PUT", { name: "Renamed" })).status, 200);
    assert.equal((await request(url, "DELETE")).status, 200);
    assert.equal((await request("/api/users/U4", "DELETE")).status, 401);
    const user = await request("/api/users", "POST", {
      username: name,
      password: "demo",
      role: "ADMIN",
    });
    assert.equal(user.status, 201);
    assert.equal(user.data.role, "STUDENT");
    const userUrl = `/api/users/${user.data._id}`;
    const changed = await request(userUrl, "PUT", {
      role: "ADMIN",
      firstName: "Updated",
    });
    assert.equal(changed.data.role, "STUDENT");
    assert.equal(changed.data.firstName, "Updated");
    assert.equal((await request(userUrl, "DELETE")).status, 200);
  } finally {
    delete process.env.A6_PROBE_WRITES;
  }
});
