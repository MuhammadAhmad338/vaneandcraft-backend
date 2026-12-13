import { Router } from "express";
import * as account from "../controllers/account.controller.js";
import * as admin from "../controllers/admin.controller.js";
import * as auth from "../controllers/auth.controller.js";
import * as cart from "../controllers/cart.controller.js";
import * as categories from "../controllers/category.controller.js";
import * as coupons from "../controllers/coupon.controller.js";
import * as customers from "../controllers/customer.controller.js";
import * as inventory from "../controllers/inventory.controller.js";
import * as misc from "../controllers/misc.controller.js";
import * as orders from "../controllers/order.controller.js";
import * as payments from "../controllers/payment.controller.js";
import * as products from "../controllers/product.controller.js";
import * as reviews from "../controllers/review.controller.js";
import * as settings from "../controllers/settings.controller.js";
import * as wishlist from "../controllers/wishlist.controller.js";
import { optionalAuth, requireAdmin, requireAuth, requirePermission as can } from "../middleware/auth.js";
import { authLimiter, orderLimiter } from "../middleware/rateLimit.js";
import { imageUpload } from "../middleware/upload.js";
import { validate } from "../middleware/validate.js";
import * as A from "../validators/admin.validators.js";
import * as AU from "../validators/auth.validators.js";
import * as C from "../validators/catalog.validators.js";
import { idParam } from "../validators/common.js";
import * as O from "../validators/order.validators.js";

export const router = Router();

router.get("/health", (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));

// ---------- Auth ----------
router.post("/auth/register", authLimiter, validate({ body: AU.registerSchema }), auth.register);
router.post("/auth/login", authLimiter, validate({ body: AU.loginSchema }), auth.login);
router.post("/auth/admin/login", authLimiter, validate({ body: AU.loginSchema }), auth.adminLogin);
router.post("/auth/forgot-password", authLimiter, validate({ body: AU.forgotPasswordSchema }), auth.forgotPassword);
router.post("/auth/reset-password", authLimiter, validate({ body: AU.resetPasswordSchema }), auth.resetPassword);
router.post("/auth/logout", auth.logout);
router.get("/auth/me", requireAuth, auth.me);

// ---------- Account (customer self-service) ----------
router.patch("/account/profile", requireAuth, validate({ body: AU.updateProfileSchema }), auth.updateProfile);
router.post(
  "/account/password",
  requireAuth,
  authLimiter,
  validate({ body: AU.changePasswordSchema }),
  auth.changePassword,
);
router.get("/account/orders", requireAuth, account.myOrders);
router.get("/account/addresses", requireAuth, account.listAddresses);
router.post("/account/addresses", requireAuth, validate({ body: O.addressSchema }), account.createAddress);
router.put(
  "/account/addresses/:id",
  requireAuth,
  validate({ params: idParam, body: O.addressSchema }),
  account.updateAddress,
);
router.delete("/account/addresses/:id", requireAuth, validate({ params: idParam }), account.deleteAddress);

// ---------- Store settings ----------
router.get("/settings", settings.publicSettings);
router.put(
  "/settings",
  requireAdmin,
  can("settings:write"),
  validate({ body: A.settingsSchema }),
  settings.updateSettings,
);

// ---------- Categories ----------
router.get("/categories", optionalAuth, categories.listCategories);
router.get("/categories/:slug", categories.getCategory);
router.post(
  "/categories",
  requireAdmin,
  can("categories:write"),
  validate({ body: C.categorySchema }),
  categories.createCategory,
);
router.put(
  "/categories/:id",
  requireAdmin,
  can("categories:write"),
  validate({ params: idParam, body: C.categorySchema.partial() }),
  categories.updateCategory,
);
router.delete(
  "/categories/:id",
  requireAdmin,
  can("categories:write"),
  validate({ params: idParam }),
  categories.deleteCategory,
);

// ---------- Products ----------
router.get("/products", optionalAuth, validate({ query: C.productQuerySchema }), products.listProducts);
router.get("/products/facets", products.productFacets);
router.get(
  "/products/id/:id",
  requireAdmin,
  can("products:read"),
  validate({ params: idParam }),
  products.getProductById,
);
router.get("/products/:slug", optionalAuth, products.getProductBySlug);
router.get("/products/:slug/related", products.relatedProducts);
router.post(
  "/products",
  requireAdmin,
  can("products:write"),
  validate({ body: C.createProductSchema }),
  products.createProduct,
);
router.put(
  "/products/:id",
  requireAdmin,
  can("products:write"),
  validate({ params: idParam, body: C.updateProductSchema }),
  products.updateProduct,
);
router.delete(
  "/products/:id",
  requireAdmin,
  can("products:delete"),
  validate({ params: idParam }),
  products.deleteProduct,
);

// ---------- Reviews ----------
router.get("/reviews/featured", reviews.featuredReviews);
router.get("/products/:productId/reviews", reviews.productReviews);
router.post("/products/:productId/reviews", requireAuth, validate({ body: C.reviewSchema }), reviews.createReview);
router.get("/reviews", requireAdmin, can("reviews:moderate"), reviews.adminListReviews);
router.patch(
  "/reviews/:id",
  requireAdmin,
  can("reviews:moderate"),
  validate({ params: idParam, body: C.reviewModerationSchema }),
  reviews.moderateReview,
);
router.delete(
  "/reviews/:id",
  requireAdmin,
  can("reviews:moderate"),
  validate({ params: idParam }),
  reviews.deleteReview,
);

// ---------- Cart & wishlist ----------
router.post("/cart/quote", optionalAuth, validate({ body: O.quoteSchema }), cart.quote);
router.get("/cart", requireAuth, cart.getCart);
router.put("/cart", requireAuth, validate({ body: O.quoteSchema }), cart.putCart);
router.post("/cart/merge", requireAuth, validate({ body: O.quoteSchema }), cart.mergeCart);
router.get("/wishlist", requireAuth, wishlist.getWishlist);
router.get("/wishlist/ids", requireAuth, wishlist.wishlistIds);
router.post("/wishlist/:productId", requireAuth, wishlist.addToWishlist);
router.delete("/wishlist/:productId", requireAuth, wishlist.removeFromWishlist);

// ---------- Orders ----------
router.post("/orders", orderLimiter, optionalAuth, validate({ body: O.createOrderSchema }), orders.placeOrder);
router.post("/orders/track", authLimiter, validate({ body: O.trackOrderSchema }), orders.trackOrder);
router.get("/orders", requireAdmin, can("orders:read"), validate({ query: O.orderQuerySchema }), orders.listOrders);
router.get(
  "/orders/export",
  requireAdmin,
  can("orders:read"),
  validate({ query: O.orderQuerySchema }),
  orders.exportOrdersCsv,
);
router.get("/orders/:id", optionalAuth, orders.getOrder);
router.patch(
  "/orders/:id/status",
  requireAdmin,
  can("orders:write"),
  validate({ params: idParam, body: O.updateOrderStatusSchema }),
  orders.patchOrderStatus,
);
router.patch(
  "/orders/:id/shipping",
  requireAdmin,
  can("orders:write"),
  validate({ params: idParam, body: O.updateShippingSchema }),
  orders.patchOrderShipping,
);
router.patch(
  "/orders/:id/cod-collected",
  requireAdmin,
  can("orders:write"),
  validate({ params: idParam }),
  orders.markCodCollected,
);

// ---------- Payments ----------
router.post("/payments/safepay/create", optionalAuth, payments.createSafepayCheckout);
router.post("/payments/safepay/verify", optionalAuth, payments.verifySafepayRedirect);
router.post("/payments/safepay/webhook", payments.safepayWebhook);
router.get("/payments/order/:orderId", optionalAuth, payments.getPaymentStatus);

// ---------- Coupons ----------
router.post("/coupons/validate", optionalAuth, coupons.validateCoupon);
router.get("/coupons", requireAdmin, can("coupons:write"), coupons.listCoupons);
router.post("/coupons", requireAdmin, can("coupons:write"), validate({ body: A.couponSchema }), coupons.createCoupon);
router.put(
  "/coupons/:id",
  requireAdmin,
  can("coupons:write"),
  validate({ params: idParam, body: A.couponUpdateSchema }),
  coupons.updateCoupon,
);
router.delete("/coupons/:id", requireAdmin, can("coupons:write"), validate({ params: idParam }), coupons.deleteCoupon);

// ---------- Customers ----------
router.get("/customers", requireAdmin, can("customers:read"), customers.listCustomers);
router.get("/customers/:id", requireAdmin, can("customers:read"), validate({ params: idParam }), customers.getCustomer);
router.patch(
  "/customers/:id/block",
  requireAdmin,
  can("customers:write"),
  validate({ params: idParam, body: A.blockSchema }),
  customers.setCustomerBlocked,
);

// ---------- Inventory ----------
router.get("/inventory", requireAdmin, can("inventory:read"), inventory.inventoryOverview);
router.post(
  "/inventory/adjust",
  requireAdmin,
  can("inventory:write"),
  validate({ body: A.inventoryAdjustSchema }),
  inventory.adjust,
);
router.get("/inventory/transactions", requireAdmin, can("inventory:read"), inventory.transactions);

// ---------- Admin ----------
router.get(
  "/admin/dashboard",
  requireAdmin,
  can("dashboard:view"),
  validate({ query: A.analyticsQuerySchema }),
  admin.dashboard,
);
router.post(
  "/uploads",
  requireAdmin,
  can("products:write", "categories:write", "settings:write"),
  imageUpload.array("images", 10),
  admin.upload,
);
router.get("/admin/staff", requireAdmin, can("staff:manage"), admin.listStaff);
router.post("/admin/staff", requireAdmin, can("staff:manage"), validate({ body: A.staffSchema }), admin.createStaff);
router.patch(
  "/admin/staff/:id",
  requireAdmin,
  can("staff:manage"),
  validate({ params: idParam, body: A.staffUpdateSchema }),
  admin.updateStaff,
);

// ---------- Misc ----------
router.post("/newsletter", authLimiter, misc.subscribe);
