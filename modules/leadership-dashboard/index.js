import { Router } from "express";
import leadershipDashboardRoute from "./routes/leadershipDashboardRoute.js";

const leadershipDashboardRouter = Router();

leadershipDashboardRouter.use("/dashboard/leadership", leadershipDashboardRoute);

export default leadershipDashboardRouter;
