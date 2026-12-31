import { Router } from "express";
import { getStoreConfig, lookupPincode } from "../controllers/storeController.js";
import { getHomepage } from "../controllers/homepageController.js";
import { addVisit, getTraffic } from "../controllers/visitController.js";
import { visitLimiter } from "../middleware/rateLimiters.js";

const router = Router();

router.get("/config", getStoreConfig);
router.get("/homepage", getHomepage);
router.get("/pincode/:pin", lookupPincode);
router.get("/traffic", getTraffic);
router.post("/visit", visitLimiter, addVisit);

export default router;
