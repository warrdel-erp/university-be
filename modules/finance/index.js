import { Router } from "express";
import feeTypeCategoryRoute from "./routes/feeTypeCategoryRoute.js";
import feeTypeCatalogRoute from "./routes/feeTypeCatalogRoute.js";
import feePlanItemRoute from "./routes/feePlanItemRoute.js";
import feePolicyRoute from "./routes/feePolicyRoute.js";
import billingScheduleRoute from "./routes/billingScheduleRoute.js";
import billingSchedulePaymentTermsRoute from "./routes/billingSchedulePaymentTermsRoute.js";
import studentFeeInvoiceRoute from "./routes/studentFeeInvoiceRoute.js";
import studentFeePaymentRoute from "./routes/studentFeePaymentRoute.js";
import studentBillingBreakdownRoute from "./routes/studentBillingBreakdownRoute.js";
import financeDashboardRoute from "./routes/financeDashboardRoute.js";

const financeRouter = Router();

financeRouter.use("/feeTypeCategory", feeTypeCategoryRoute);
financeRouter.use("/feeTypeCatalog", feeTypeCatalogRoute);
financeRouter.use("/feePlanItem", feePlanItemRoute);
financeRouter.use("/feePolicy", feePolicyRoute);
financeRouter.use("/billingSchedule", billingScheduleRoute);
financeRouter.use("/billingSchedulePaymentTerms", billingSchedulePaymentTermsRoute);
financeRouter.use("/studentFeeInvoice", studentFeeInvoiceRoute);
financeRouter.use("/studentFeePayment", studentFeePaymentRoute);
financeRouter.use("/studentBillingBreakdown", studentBillingBreakdownRoute);
financeRouter.use("/financeDashboard", financeDashboardRoute);

export default financeRouter;
