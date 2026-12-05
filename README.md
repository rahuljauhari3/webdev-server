# Kambaz HTTP server — A6

Separate Express/TypeScript companion for `webdev-client`. Kambaz collections, Lab 6 todos, and sessions persist in MongoDB through Mongoose and connect-mongo. Lab 5 exercises keep their original in-memory behavior.

## Run and test

Node.js 22.16 or newer:

```sh
npm ci
cp .env.example .env
# Start MongoDB locally, or set DATABASE_CONNECTION_STRING to your Atlas URI.
npm run seed
npm run dev
```

Production: `npm start`. Checks: `npm run typecheck && npm test`.

The server listens on `PORT` (default 4000). `CLIENT_URL` is the allowed client origin, or a comma-separated list of origins. `SERVER_ENV=production` enables secure cross-site cookies. Set a random `SESSION_SECRET` on Render; never commit `.env` files.

## API

- `/`, `/hello`, `/lab5/welcome`: greetings.
- `/lab5/{add,subtract,multiply,divide}/:a/:b` and `/lab5/calculator?operation=add&a=12&b=30`.
- `/lab5/assignment`, `/lab5/assignment/title`, and title/score/completed update paths.
- `/lab5/module`, `/lab5/module/name`, and name/description update paths.
- `/lab5/todos`, `?completed=true`, `/:id`, `/create`, `/:id/delete`, and title/completed/description update paths. The legacy GET mutations remain only for the early lab exercises.
- `POST /lab5/todos`, `PUT /lab5/todos/:id`, `DELETE /lab5/todos/:id`. Invalid input returns 400; missing records return 404.
- `POST /api/users/{signin,signup,signout}`, `GET /api/users/profile`, `GET/POST /api/users`, `PUT/DELETE /api/users/:userId`.
- `GET/POST /api/courses`, `GET/PUT/DELETE /api/courses/:courseId`.
- `GET /api/users/:userId/courses`, `POST /api/users/current/courses`. `current` resolves the session user; creating a course enrolls its creator.
- `POST/DELETE /api/users/:userId/courses/:courseId`, `GET /api/enrollments`.
- `GET/POST /api/courses/:courseId/modules`, `PUT/DELETE /api/modules/:moduleId`.
- `GET/POST /api/courses/:courseId/assignments`, `GET/PUT/DELETE /api/assignments/:assignmentId`.
- `GET /api/courses/:courseId/users`.

Public reads support the assignment checker. Course/module/assignment writes require a faculty/admin session. Students can manage their own enrollment. User responses exclude passwords. Demo accounts: `rahul`, `alex`, `sam`, `faculty`, each with password `123`.

## Render

Create a free Node web service from this repository's `ch6` branch. Build: `npm ci`; start: `npm start`; health check: `/lab6/status`. A `render.yaml` Blueprint is included.

Set `SERVER_ENV=production`, `CLIENT_URL` to the actual Vercel ch6 branch origin, and a random `SESSION_SECRET`. Copy the actual Render HTTPS origin into the client's Vercel preview `NEXT_PUBLIC_HTTP_SERVER`, and redeploy the client. No guessed deployment URL is embedded in source.

Changes, signups, enrollments, and sessions survive server restarts. Keep SESSION_SECRET stable. Classroom plaintext passwords are only for this instructional app.

Set DATABASE_CONNECTION_STRING to an Atlas URI with `/kambaz` as its database path. Create a new Render service for ch6; preserve the previous assignment service. Run `npm run seed` against the new database before grading. This inserts missing seed IDs without replacing existing documents. Tests use an isolated MongoDB process and do not touch your configured database. The first test run may download a MongoDB binary.

Lab 6 adds `GET /lab6/status`, `GET/POST /lab6/todos`, `GET/PUT/DELETE /lab6/todos/:id`, and `?completed=true|false`. Users support `GET /api/users/:id`, `?role=`, and case-insensitive literal partial `?name=` searches. Duplicate usernames return 409; invalid schema data returns 400.

No push, deployment, Atlas provisioning, or submission is performed by the local setup.
