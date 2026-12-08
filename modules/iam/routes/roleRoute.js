import {Router} from  'express'
const router =  Router();
import {
  addRole,
  getAllRole,
  getSingleRoleDetails,
  updateRole,
  updateRoleStatus,
  deleteRole,
  getRolePermissions,
  assignRolePermissions
} from "../controllers/roleController.js";
import userAuth from "../../../middleware/authUser.js"
import { checkAccess } from "../../../middleware/checkAccess.js";
import { PERMISSIONS } from "../../../const/permissions.js";

router.post('/', userAuth, checkAccess(PERMISSIONS.ROLES_ACCESS_CONTROL_ADD.value, null), addRole);
router.get('/', userAuth, checkAccess(PERMISSIONS.ROLES_ACCESS_CONTROL.value, null), getAllRole);
router.get('/single' ,userAuth, checkAccess(PERMISSIONS.ROLES_ACCESS_CONTROL.value, null), getSingleRoleDetails);
router.patch('/' ,userAuth, checkAccess(PERMISSIONS.ROLES_ACCESS_CONTROL.value, null), updateRole);
router.patch('/status', userAuth, checkAccess(PERMISSIONS.ROLES_ACCESS_CONTROL.value, null), updateRoleStatus);
router.patch('/:roleId/status', userAuth, checkAccess(PERMISSIONS.ROLES_ACCESS_CONTROL.value, null), updateRoleStatus);
router.delete('/' ,userAuth, checkAccess(PERMISSIONS.ROLES_ACCESS_CONTROL.value, null), deleteRole);
router.delete('/:roleId', userAuth, checkAccess(PERMISSIONS.ROLES_ACCESS_CONTROL.value, null), deleteRole);

router.get('/permissions/:roleId', userAuth, checkAccess(PERMISSIONS.ROLES_ACCESS_CONTROL.value), getRolePermissions);
router.post('/permissions/assign', userAuth, checkAccess(PERMISSIONS.ROLES_ACCESS_CONTROL_ASSIGN.value), assignRolePermissions);

export default router;
