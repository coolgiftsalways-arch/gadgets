// Read-only business report for the private Google Sheet. Only GET routes belong here.
import { Router } from "express";
import { reportLists, reportOrders, reportVisits } from "../controllers/reportController.js";
import { reportLimiter } from "../middleware/rateLimiters.js";
import requireReportKey from "../middleware/requireReportKey.js";

const router = Router();

router.use(reportLimiter, requireReportKey);
router.get("/orders", reportOrders);
router.get("/visits", reportVisits);
router.get("/lists", reportLists);

export default router;
