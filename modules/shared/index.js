import { Router } from "express";
import logsRoute from "./routes/logsRoute.js";
import auditLogRoute from "./routes/auditLogRoute.js";
import dashboardRoute from "./routes/dashboardRoute.js";
import optionsRoute from "./routes/optionsRoute.js";
import noticeRoute from "./routes/noticeRoute.js";
import s3FileRoute from "./routes/s3FileRoute.js";
import mainRoute from "./routes/mainRoute.js";
import settingRoute from "./routes/settingRoute.js";
import downloadRoute from "./routes/downloadRoute.js";
import codeMasterRoute from "./routes/codeMasterRoute.js";
import jobSettingsRoutes from "./routes/jobSettingsRoutes.js";
import jobRoutes from "./routes/jobRoutes.js";

const sharedRouter = Router();

sharedRouter.use("/api/logs", logsRoute);
sharedRouter.use("/api/audit-logs", auditLogRoute);
sharedRouter.use("/dashboard", dashboardRoute);
sharedRouter.use("/options", optionsRoute);
sharedRouter.use("/notice", noticeRoute);
sharedRouter.use("/fileUpload", s3FileRoute);
sharedRouter.use("/main", mainRoute);
sharedRouter.use("/setting", settingRoute);
sharedRouter.use("/download", downloadRoute);
sharedRouter.use("/codeMaster", codeMasterRoute);
sharedRouter.use("/jobSetting", jobSettingsRoutes);
sharedRouter.use("/jobs", jobRoutes);

export default sharedRouter;
