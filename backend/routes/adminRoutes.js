import { Router } from "express";
import requireAdmin from "../middleware/requireAdmin.js";
import { loginLimiter } from "../middleware/rateLimiters.js";
import {
  earnings,
  login,
  me,
  notifications,
  readAllNotifications,
  sendTestEmail,
  stats,
  system,
  visitors,
} from "../controllers/adminController.js";
import {
  deleteOrder,
  exportOrders,
  getOrder,
  listOrders,
  recheckPayment,
  resendEmail,
  updateOrder,
} from "../controllers/adminOrderController.js";
import { getCustomer, listCustomers } from "../controllers/adminCustomerController.js";
import {
  createProduct,
  deleteProduct,
  listProducts,
  reorderProducts,
  updateProduct,
} from "../controllers/adminProductController.js";
import {
  deleteMessage,
  deleteSubscriber,
  exportSubscribers,
  listMessages,
  listSubscribers,
  updateMessage,
} from "../controllers/adminInboxController.js";
import { cloudinarySignature, uploadMedia, uploadVideo } from "../controllers/mediaController.js";
import { getHomepageAdmin, saveHomepage } from "../controllers/homepageController.js";
import {
  couriers,
  send,
  ship,
  shiprocketCouriers,
  shiprocketSend,
  shiprocketShip,
  shiprocketSync,
  sync,
  track,
} from "../controllers/shippingController.js";
import {
  createCoupon,
  deleteCoupon,
  listCoupons,
  updateCoupon,
} from "../controllers/adminCouponController.js";

import {
  adminCreateReview,
  adminDeleteReview,
  adminListReviews,
  adminUpdateReview,
} from "../controllers/reviewController.js";

import { listAbandoned, updateAbandoned } from "../controllers/abandonedController.js";
import { getSettings, updateSettings } from "../controllers/adminSettingsController.js";

const router = Router();

router.post("/login", loginLimiter, login);

// Everything below needs a valid admin token.
router.use(requireAdmin);

router.get("/me", me);
router.get("/stats", stats);
router.get("/earnings", earnings);
router.get("/visitors", visitors);
router.get("/notifications", notifications);
router.post("/notifications/read-all", readAllNotifications);
router.get("/system", system);
router.post("/system/test-email", sendTestEmail);

router.get("/orders", listOrders);
router.get("/orders/export.csv", exportOrders);
router.get("/orders/:id", getOrder);
router.patch("/orders/:id", updateOrder);
router.delete("/orders/:id", deleteOrder);
router.post("/orders/:id/email", resendEmail);
router.post("/orders/:id/recheck-payment", recheckPayment);
router.get("/orders/:id/couriers", couriers);
router.post("/orders/:id/ship", ship);
router.post("/orders/:id/send", send);
router.post("/orders/:id/sync", sync);
router.post("/orders/:id/tracking", track);
router.get("/orders/:id/shiprocket/couriers", shiprocketCouriers);
router.post("/orders/:id/shiprocket/ship", shiprocketShip);
router.post("/orders/:id/shiprocket/send", shiprocketSend);
router.post("/orders/:id/shiprocket/sync", shiprocketSync);

router.get("/coupons", listCoupons);
router.post("/coupons", createCoupon);
router.patch("/coupons/:id", updateCoupon);
router.delete("/coupons/:id", deleteCoupon);

router.get("/customers", listCustomers);
router.get("/customers/:phone", getCustomer);

router.get("/products", listProducts);
router.post("/products", createProduct);
router.put("/products/order", reorderProducts);
router.patch("/products/:id", updateProduct);
router.delete("/products/:id", deleteProduct);
router.post("/media", uploadMedia);
router.post("/media/video", uploadVideo);
router.post("/media/cloudinary-signature", cloudinarySignature);

router.get("/abandoned", listAbandoned);
router.patch("/abandoned/:phone", updateAbandoned);

router.get("/reviews", adminListReviews);
router.post("/reviews", adminCreateReview);
router.patch("/reviews/:id", adminUpdateReview);
router.delete("/reviews/:id", adminDeleteReview);

router.get("/settings", getSettings);
router.put("/settings", updateSettings);

router.get("/homepage", getHomepageAdmin);
router.put("/homepage", saveHomepage);

router.get("/subscribers", listSubscribers);
router.get("/subscribers/export.csv", exportSubscribers);
router.delete("/subscribers/:id", deleteSubscriber);

router.get("/messages", listMessages);
router.patch("/messages/:id", updateMessage);
router.delete("/messages/:id", deleteMessage);

export default router;
