import { createApp } from "./app";
import { connectDatabase } from "./database";
try {
  await connectDatabase();
  const port = Number(process.env.PORT || 4000);
  createApp().listen(port, () =>
    console.log(`Kambaz HTTP server listening on port ${port}`),
  );
} catch {
  console.error(
    "Unable to connect to MongoDB. Check DATABASE_CONNECTION_STRING and database availability.",
  );
  process.exit(1);
}
