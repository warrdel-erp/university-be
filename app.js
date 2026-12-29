import "dotenv/config";
import express, { json, urlencoded } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import fileUpload from "express-fileupload";
import { setupLogging } from "./middleware/morganLogger.js";
import httpAuditLogger from "./middleware/httpAuditLogger.js";

const app = express();

import studentModule from "./modules/student/index.js";
import organizationModule from "./modules/organization/index.js";
import academicsModule from "./modules/academics/index.js";
import iamModule from "./modules/iam/index.js";
import hrmsModule from "./modules/hrms/index.js";
import timetableModule from "./modules/timetable/index.js";
import libraryModule from "./modules/library/index.js";
import financeModule from "./modules/finance/index.js";
import assetManagementModule from "./modules/asset-management/index.js";
import dormitoryModule from "./modules/dormitory/index.js";
import examinationModule from "./modules/examination/index.js";
import transportModule from "./modules/transport/index.js";
import sharedModule from "./modules/shared/index.js";
import leadershipDashboardModule from "./modules/leadership-dashboard/index.js";

// middleware
setupLogging(app);

app.use((req, res, next) => {
  if (req.originalUrl.startsWith("/answerSheetQr/splitPdf")) {
    return next();
  }
  fileUpload()(req, res, next);
});
app.use(json());
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    return res.status(400).json({
      message: "Invalid JSON in request body",
      hint: "Empty Postman variables produce invalid JSON — run create steps in order or set collection variables.",
      error: err.message,
    });
  }
  next(err);
});
app.use(cookieParser());
app.use(
  cors({
    origin: process.env.FRONTEND_URL
      ? [process.env.FRONTEND_URL, "http://localhost:3000", "http://localhost:5173"]
      : true,
    credentials: true,
    exposedHeaders: ["Content-Disposition", "X-Hall-Ticket-Count"],
  })
);
app.use(urlencoded({ extended: true }));
app.use(httpAuditLogger);

// Domain Modules
app.use(organizationModule);
app.use(academicsModule);
app.use(examinationModule);
app.use(financeModule);
app.use(libraryModule);
app.use(assetManagementModule);
app.use(studentModule);
app.use(hrmsModule);
app.use(timetableModule);
app.use(dormitoryModule);
app.use(transportModule);
app.use(iamModule);
app.use(sharedModule);
app.use(leadershipDashboardModule);

export { app };
export default app;
