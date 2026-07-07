import { Router, type IRouter } from "express";
import { HealthCheckResponse } from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/healthz", (_req, res) => {
  const data = {
    ...HealthCheckResponse.parse({ status: "ok" }),
    environment: process.env.NODE_ENV ?? "development",
    commitSha: process.env.RAILWAY_GIT_COMMIT_SHA ?? null,
    serviceId: process.env.RAILWAY_SERVICE_ID ?? null,
  };
  res.json(data);
});

export default router;
