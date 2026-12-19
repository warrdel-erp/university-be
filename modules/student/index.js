import { Router } from "express";
import studentRoute from "./routes/studentRoute.js";
import academicGroupRoute from "./routes/academicGroupRoute.js";
import classSectionRoute from "./routes/classSectionRoute.js";
import previousAcademicRoute from "./routes/previousAcademicRoute.js";
import studentDeactiveRequestRoute from "./routes/studentDeactiveRequestRoute.js";
import studentPromoteRoute from "./routes/studentPromoteRoute.js";

const studentRouter = Router();

studentRouter.use("/student", studentRoute);
studentRouter.use("/academicGroup", academicGroupRoute);
studentRouter.use("/classSections", classSectionRoute);
studentRouter.use("/previousAcademic", previousAcademicRoute);
studentRouter.use("/student-deactive-requests", studentDeactiveRequestRoute);
studentRouter.use("/studentPromote", studentPromoteRoute);

export default studentRouter;

