import { registerPushToken } from "../../platform/push";
import { RegisterPushToken } from "@inspev/schema";
import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { EnrollmentRequest } from "@inspev/schema";
import { deviceAuth } from "./auth.middleware";
import * as service from "./auth.service";

/**
 * Public-facing auth surface for the device. Pairing (`/enroll`) is open by
 * design — it's the bootstrap, protected by the single-use enrollment code, not
 * a token. `/me` requires the device token.
 */
export const authRoutes = new Hono()
  .post("/enroll", zValidator("json", EnrollmentRequest), async (c) => {
    const session = await service.enroll(c.req.valid("json").code);
    return c.json(session, 201);
  })
  .get("/me", deviceAuth, async (c) => {
    return c.json(await service.me(c.get("inspectorId")));
  })
  // The device registers its Expo push token (FCM-backed) to receive work-order pushes.
  .post("/push-token", deviceAuth, zValidator("json", RegisterPushToken), async (c) => {
    const { token, platform } = c.req.valid("json");
    await registerPushToken(c.get("inspectorId"), token, platform);
    return c.body(null, 204);
  });
