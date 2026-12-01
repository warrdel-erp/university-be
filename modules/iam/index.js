import { Router } from "express";
import userRoute from "./routes/userRoute.js";
import roleRoute from "./routes/roleRoute.js";
import permissionRoute from "./routes/permissionRoute.js";
import rolePermissionsRoute from "./routes/rolePermissionsRoute.js";
import userRolePermissionRoute from "./routes/userRolePermissionRoute.js";
import userPermissionRoute from "./routes/userPermissionRoute.js";
// Legacy route consolidated into /department (kept unmounted to match prior app.js behavior)
// import subAccountRoute from "./routes/subAccountRoute.js";

const iamRouter = Router();

iamRouter.use("/user", userRoute);
iamRouter.use("/role", roleRoute);
iamRouter.use("/permission", permissionRoute);
iamRouter.use("/rolePermissions", rolePermissionsRoute);
iamRouter.use("/userRolePermission", userRolePermissionRoute);
iamRouter.use("/authorization", userPermissionRoute);

export default iamRouter;
