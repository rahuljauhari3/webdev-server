import type { Express } from "express";
import mongoose from "mongoose";
import { TodoModel } from "../Kambaz/models";
import { boolean, HttpError, requiredText } from "../http";
export default function Lab6(app: Express) {
  app.get("/lab6/status", (_req, res) =>
    res.json({
      mongo: mongoose.connection.readyState === 1,
      readyState: mongoose.connection.readyState,
      database: mongoose.connection.name,
      note: process.env.DATABASE_CONNECTION_STRING
        ? "DATABASE_CONNECTION_STRING configured"
        : "DATABASE_CONNECTION_STRING not set; using localhost",
    }),
  );
  app.get("/lab6/todos", async (req, res) => {
    const filter =
      req.query.completed === undefined
        ? {}
        : { completed: boolean(req.query.completed) };
    res.json(await TodoModel.find(filter).lean());
  });
  app.post("/lab6/todos", async (req, res) => {
    res
      .status(201)
      .json(
        await TodoModel.create({
          title: requiredText(req.body.title, "Title"),
          description:
            typeof req.body.description === "string"
              ? req.body.description
              : "",
          completed:
            req.body.completed === undefined
              ? false
              : boolean(req.body.completed),
        }),
      );
  });
  app.get("/lab6/todos/:id", async (req, res) => {
    const todo = await TodoModel.findById(String(req.params.id)).lean();
    if (!todo) throw new HttpError(404, "Todo not found");
    res.json(todo);
  });
  app.put("/lab6/todos/:id", async (req, res) => {
    const changes: Record<string, unknown> = {};
    if (req.body.title !== undefined)
      changes.title = requiredText(req.body.title, "Title");
    if (req.body.completed !== undefined)
      changes.completed = boolean(req.body.completed);
    if (typeof req.body.description === "string")
      changes.description = req.body.description;
    const todo = await TodoModel.findByIdAndUpdate(
      String(req.params.id),
      { $set: changes },
      { returnDocument: "after", runValidators: true },
    ).lean();
    if (!todo) throw new HttpError(404, "Todo not found");
    res.json(todo);
  });
  app.delete("/lab6/todos/:id", async (req, res) => {
    if (!(await TodoModel.findByIdAndDelete(String(req.params.id))))
      throw new HttpError(404, "Todo not found");
    res.sendStatus(200);
  });
}
