/**
 * Starts a throwaway in-memory MongoDB on port 27017 for local development
 * when you don't have MongoDB installed. Data is lost when this process stops.
 */
import { MongoMemoryServer } from "mongodb-memory-server";

const port = Number(process.env.MEMORY_DB_PORT ?? 27017);
const server = await MongoMemoryServer.create({ instance: { port, dbName: "vaneandcraft" } });
console.log(`In-memory MongoDB running at ${server.getUri()}  (Ctrl+C to stop)`);
const stop = async () => {
  await server.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
