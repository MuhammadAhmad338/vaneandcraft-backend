import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import { env, isProd } from "./config/env.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";
import { apiLimiter } from "./middleware/rateLimit.js";
import { router } from "./routes/index.js";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  app.use(helmet());
  app.use(
    cors({
      origin: env.CLIENT_URL.split(",").map((s) => s.trim()),
      credentials: true,
    }),
  );
  app.use(
    express.json({
      limit: "1mb",
      // Keep raw bytes for webhook HMAC verification.
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      },
    }),
  );
  app.use(express.urlencoded({ extended: false }));
  app.use(cookieParser());
  if (!isProd) app.use(morgan("dev"));

  app.use("/api", apiLimiter, router);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
