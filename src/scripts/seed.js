/**
 * Seeds store settings and a Super Admin (from SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD).
 *   npm run seed              -> settings + admin only; the store starts empty (idempotent)
 *   npm run seed -- --sample  -> also adds sample categories, 15 products and two coupons
 *   npm run seed -- --demo    -> sample catalog + demo customers, orders and reviews for the dashboard
 *   npm run seed -- --reset -> DROPS the database first (development only)
 */
import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import { env, isProd } from "../config/env.js";
import {
  CategoryModel,
  CouponModel,
  InventoryTransactionModel,
  OrderModel,
  PaymentModel,
  ProductModel,
  ReviewModel,
  UserModel,
  getSettings,
  nextSequence,
} from "../models/index.js";

const args = new Set(process.argv.slice(2));
const img = (id, alt) => ({ url: `https://images.unsplash.com/photo-${id}?w=1400&q=80&auto=format&fit=crop`, alt });

const IMG = {
  derby: "1449505278894-297fdb3edbc1",
  oxford: "1614252235316-8c857d38b5f4",
  wingtip: "1614253429340-98120bd6d753",
  monk: "1533867617858-e7b97e060509",
  tanBrogue: "1603191659812-ee978eeeef76",
  greenBrogue: "1560343090-f0409e92791a",
  loafer: "1616406432452-07bc5938759d",
  minimalSneaker: "1603808033192-082d6919d3e1",
  hiTop: "1631984564919-1f6b2313a71c",
  sandal: "1562273138-f46be4ebdf33",
  bootLace: "1520639888713-7851133b1ed0",
  chelsea: "1531310197839-ccf54634509e",
  workBoot: "1605812860427-4024433a70fd",
  darkBoot: "1608256246200-53e635b5b65f",
};

const CATEGORIES = [
  {
    name: "Men's Formal Shoes",
    slug: "formal",
    description: "Oxfords, derbies and monk straps in full-grain leather.",
    image: img(IMG.oxford, "Formal shoes"),
  },
  {
    name: "Men's Casual Shoes",
    slug: "casual",
    description: "Everyday leather and suede for off-duty days.",
    image: img(IMG.greenBrogue, "Casual shoes"),
  },
  {
    name: "Sneakers",
    slug: "sneakers",
    description: "Clean, minimal sneakers built for city miles.",
    image: img(IMG.minimalSneaker, "Sneakers"),
  },
  {
    name: "Loafers",
    slug: "loafers",
    description: "Slip-on refinement, from penny to horsebit.",
    image: img(IMG.loafer, "Loafers"),
  },
  {
    name: "Sandals",
    slug: "sandals",
    description: "Handcrafted sandals and Peshawari chappals for warm days.",
    image: img(IMG.sandal, "Sandals"),
  },
  {
    name: "Boots",
    slug: "boots",
    description: "Chelsea, chukka and lace-up boots for cooler months.",
    image: img(IMG.chelsea, "Boots"),
  },
];

const sizes = (stocks, start = 39) => stocks.map((stock, i) => ({ size: String(start + i), stock }));

const leatherAttrs = (extra = []) =>
  [
    ["Upper", "Full-grain cow leather"],
    ["Lining", "Breathable goat leather"],
    ["Sole", "Leather sole with rubber heel"],
    ["Construction", "Blake stitched"],
    ["Made in", "Lahore, Pakistan"],
    ...extra,
  ].map(([name, value]) => ({ name, value }));

const PRODUCTS = [
  {
    cat: "formal",
    name: "Premium Leather Formal Shoes",
    sku: "VC-FRM-001",
    price: 14500,
    salePrice: 12900,
    images: [img(IMG.oxford, "Premium leather formal shoes"), img(IMG.derby, "Side profile")],
    variants: sizes([0, 5, 10, 8, 4, 6]),
    material: "Full-grain leather",
    isFeatured: true,
    shortDescription: "Our signature cap-toe oxford, hand-lasted and burnished by hand.",
  },
  {
    cat: "formal",
    name: "Heritage Wingtip Brogue",
    sku: "VC-FRM-002",
    price: 16900,
    images: [img(IMG.wingtip, "Wingtip brogue"), img(IMG.tanBrogue, "Brogue detailing")],
    variants: sizes([3, 6, 9, 7, 5, 2]),
    material: "Calf leather",
    isFeatured: true,
    isNewArrival: true,
    shortDescription: "Full brogue wingtip with hand-punched medallion toe.",
  },
  {
    cat: "formal",
    name: "Double Monk Strap",
    sku: "VC-FRM-003",
    price: 15900,
    salePrice: 13500,
    images: [img(IMG.monk, "Double monk strap")],
    variants: sizes([2, 4, 6, 6, 3, 1]),
    material: "Polished calf leather",
    shortDescription: "Twin buckles, sleek last, made for suits and sherwanis alike.",
  },
  {
    cat: "formal",
    name: "Classic Plain-Toe Derby",
    sku: "VC-FRM-004",
    price: 12500,
    images: [img(IMG.derby, "Plain-toe derby"), img(IMG.oxford, "Derby pair")],
    variants: sizes([5, 8, 12, 10, 6, 4]),
    material: "Full-grain leather",
    shortDescription: "An open-laced derby that works from office to wedding.",
  },
  {
    cat: "casual",
    name: "Tan Suede Brogue",
    sku: "VC-CAS-001",
    price: 10900,
    salePrice: 8900,
    images: [img(IMG.tanBrogue, "Tan suede brogue")],
    variants: sizes([4, 7, 9, 8, 5, 3]),
    material: "Suede",
    isNewArrival: true,
    shortDescription: "Soft suede brogue with a flexible crepe sole.",
  },
  {
    cat: "casual",
    name: "Emerald Suede Longwing",
    sku: "VC-CAS-002",
    price: 11500,
    images: [img(IMG.greenBrogue, "Emerald suede longwing")],
    variants: sizes([2, 3, 5, 4, 2, 0]),
    material: "Italian suede",
    isFeatured: true,
    shortDescription: "A statement colour on a timeless longwing pattern.",
  },
  {
    cat: "sneakers",
    name: "Minimal Leather Sneaker",
    sku: "VC-SNK-001",
    price: 9500,
    images: [img(IMG.minimalSneaker, "Minimal leather sneaker")],
    variants: sizes([8, 12, 15, 14, 10, 6]),
    material: "Nappa leather",
    isFeatured: true,
    isNewArrival: true,
    shortDescription: "Clean white nappa with a tan suede heel tab and cupsole.",
  },
  {
    cat: "sneakers",
    name: "Night Runner High-Top",
    sku: "VC-SNK-002",
    price: 11900,
    salePrice: 9900,
    images: [img(IMG.hiTop, "Night runner high-top")],
    variants: sizes([3, 6, 8, 8, 4, 2]),
    material: "Knit and synthetic leather",
    isNewArrival: true,
    shortDescription: "Cushioned high-top with contrast laces and a grippy outsole.",
  },
  {
    cat: "loafers",
    name: "Horsebit Leather Loafer",
    sku: "VC-LOF-001",
    price: 13900,
    images: [img(IMG.loafer, "Horsebit leather loafer")],
    variants: sizes([3, 5, 7, 7, 4, 2]),
    material: "Burnished calf leather",
    isFeatured: true,
    shortDescription: "Polished metal bit, hand-sewn apron, all-day comfort.",
  },
  {
    cat: "loafers",
    name: "Penny Loafer",
    sku: "VC-LOF-002",
    price: 11900,
    salePrice: 10500,
    images: [img(IMG.loafer, "Penny loafer")],
    variants: sizes([4, 6, 8, 6, 3, 1]),
    material: "Calf leather",
    shortDescription: "The original slip-on, cut from a single piece of leather.",
  },
  {
    cat: "sandals",
    name: "Handcrafted Leather Sandal",
    sku: "VC-SND-001",
    price: 5900,
    images: [img(IMG.sandal, "Handcrafted leather sandal")],
    variants: sizes([6, 10, 12, 10, 8, 5]),
    material: "Vegetable-tanned leather",
    isNewArrival: true,
    shortDescription: "Cross-strap sandal on a cushioned cork footbed.",
  },
  {
    cat: "sandals",
    name: "Peshawari Chappal",
    sku: "VC-SND-002",
    price: 6900,
    images: [img(IMG.sandal, "Peshawari chappal")],
    variants: sizes([5, 8, 11, 9, 7, 4]),
    material: "Buffalo leather",
    isFeatured: true,
    shortDescription: "Traditional Peshawari, hand-stitched with a double-layer sole.",
  },
  {
    cat: "boots",
    name: "Chelsea Boot",
    sku: "VC-BOT-001",
    price: 17900,
    salePrice: 15900,
    images: [img(IMG.chelsea, "Chelsea boot"), img(IMG.darkBoot, "Chelsea boot detail")],
    variants: sizes([2, 4, 6, 5, 3, 2]),
    material: "Waxed suede",
    isFeatured: true,
    shortDescription: "Elastic-gusset Chelsea in tobacco suede.",
  },
  {
    cat: "boots",
    name: "Rugged Lace-Up Boot",
    sku: "VC-BOT-002",
    price: 18900,
    images: [img(IMG.bootLace, "Rugged lace-up boot"), img(IMG.workBoot, "Lace-up boot pair")],
    variants: sizes([1, 3, 5, 4, 3, 1]),
    material: "Oiled leather",
    isNewArrival: true,
    shortDescription: "Goodyear-welted work boot that only gets better with wear.",
  },
  {
    cat: "boots",
    name: "Espresso Chukka Boot",
    sku: "VC-BOT-003",
    price: 15500,
    images: [img(IMG.darkBoot, "Espresso chukka boot")],
    variants: sizes([3, 5, 7, 6, 4, 2]),
    material: "Crazy-horse leather",
    shortDescription: "A two-eyelet chukka for smart-casual winters.",
  },
];

function describe(p) {
  return [
    `${p.shortDescription ?? ""}`,
    "",
    `The ${p.name} is cut and stitched by our craftsmen in Lahore using ${String(p.material ?? "premium leather").toLowerCase()} sourced from certified Pakistani tanneries. Each pair is lasted by hand, so the leather settles to your foot within the first week.`,
    "",
    "Care: wipe with a soft dry cloth, use a cedar shoe tree and condition every few months.",
  ].join("\n");
}

async function seedCatalog() {
  const catBySlug = new Map();
  for (const [i, c] of CATEGORIES.entries()) {
    const doc = await CategoryModel.findOneAndUpdate(
      { slug: c.slug },
      { $setOnInsert: { ...c, sortOrder: i, isActive: true } },
      { upsert: true, returnDocument: "after" },
    );
    catBySlug.set(c.slug, doc._id);
  }
  console.log(`✓ ${CATEGORIES.length} categories`);

  let created = 0;
  for (const p of PRODUCTS) {
    if (await ProductModel.exists({ sku: String(p.sku) })) continue;
    const { cat, ...rest } = p;
    const slug = String(p.name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
    const product = await ProductModel.create({
      ...rest,
      slug,
      category: catBySlug.get(cat),
      description: describe(p),
      attributes: leatherAttrs([["Fit", "True to size. Wide feet: go half a size up."]]),
      isPublished: true,
    });
    await InventoryTransactionModel.insertMany(
      product.variants.map((v) => ({
        product: product._id,
        size: v.size,
        change: v.stock,
        stockAfter: v.stock,
        reason: "initial",
        note: "Seed",
      })),
    );
    created++;
  }
  console.log(`✓ ${created} products created (${PRODUCTS.length - created} already existed)`);
}

async function seedAdmin() {
  const existing = await UserModel.findOne({ email: env.SEED_ADMIN_EMAIL });
  if (existing) {
    console.log(`✓ Super Admin already exists: ${env.SEED_ADMIN_EMAIL}`);
    return;
  }
  await UserModel.create({
    name: "Store Owner",
    email: env.SEED_ADMIN_EMAIL,
    password: env.SEED_ADMIN_PASSWORD,
    role: "super_admin",
  });
  console.log(`✓ Super Admin created: ${env.SEED_ADMIN_EMAIL} / ${env.SEED_ADMIN_PASSWORD}  (change this password!)`);
}

async function seedCoupons() {
  const coupons = [
    {
      code: "WELCOME10",
      description: "10% off your first order",
      discountType: "percentage",
      value: 10,
      minOrderAmount: 3000,
      maxDiscount: 2000,
      perUserLimit: 1,
    },
    {
      code: "FLAT1000",
      description: "Rs 1,000 off orders over Rs 12,000",
      discountType: "fixed",
      value: 1000,
      minOrderAmount: 12000,
      usageLimit: 500,
    },
  ];
  for (const c of coupons) await CouponModel.updateOne({ code: c.code }, { $setOnInsert: c }, { upsert: true });
  console.log(`✓ Coupons: ${coupons.map((c) => c.code).join(", ")}`);
}

async function seedDemo() {
  const names = [
    "Ayesha Khan",
    "Bilal Ahmed",
    "Hamza Siddiqui",
    "Fatima Malik",
    "Usman Tariq",
    "Zainab Raza",
    "Ali Hassan",
    "Sana Javed",
  ];
  const cities = [
    ["Lahore", "Punjab"],
    ["Karachi", "Sindh"],
    ["Islamabad", "Islamabad Capital Territory"],
    ["Peshawar", "Khyber Pakhtunkhwa"],
    ["Faisalabad", "Punjab"],
    ["Multan", "Punjab"],
    ["Quetta", "Balochistan"],
  ];
  const customers = [];
  for (const [i, name] of names.entries()) {
    const email = `${name.split(" ")[0].toLowerCase()}@example.com`;
    let u = await UserModel.findOne({ email });
    if (!u)
      u = await UserModel.create({
        name,
        email,
        phone: `0300${String(1000000 + i * 1371).slice(0, 7)}`,
        password: "Customer!2026",
        role: "customer",
      });
    customers.push(u);
  }
  const products = await ProductModel.find({ isPublished: true }).lean();
  const statuses = [
    "delivered",
    "delivered",
    "delivered",
    "shipped",
    "processing",
    "confirmed",
    "pending",
    "pending",
    "cancelled",
    "returned",
  ];

  if ((await OrderModel.countDocuments()) < 10) {
    for (let i = 0; i < 40; i++) {
      const c = customers[i % customers.length];
      const [city, province] = cities[i % cities.length];
      const picks = [
        products[(i * 7) % products.length],
        ...(i % 3 === 0 ? [products[(i * 3 + 1) % products.length]] : []),
      ];
      const items = picks.map((p, k) => {
        const price = p.salePrice && p.salePrice < p.price ? p.salePrice : p.price;
        const v = p.variants[(i + k) % p.variants.length];
        return {
          product: p._id,
          name: p.name,
          slug: p.slug,
          sku: `${p.sku}-${v.size}`,
          size: v.size,
          price,
          quantity: 1 + (i % 4 === 0 ? 1 : 0),
          image: p.images[0]?.url,
          lineTotal: 0,
        };
      });
      items.forEach((it) => (it.lineTotal = it.price * it.quantity));
      const subtotal = items.reduce((s, it) => s + it.lineTotal, 0);
      const shippingFee = subtotal >= 7500 ? 0 : 250;
      const status = statuses[i % statuses.length];
      const paymentMethod = i % 4 === 0 ? "safepay" : "cod";
      const createdAt = new Date(Date.now() - ((i * 37) % 60) * 86_400_000 - (i % 12) * 3_600_000);
      const paid = paymentMethod === "safepay" ? status !== "cancelled" : status === "delivered";
      const order = await OrderModel.create({
        orderNumber: `VC${100000 + (await nextSequence("order"))}`,
        user: c._id,
        customer: { fullName: c.name, phone: c.phone ?? "03001234567", email: c.email },
        shippingAddress: {
          province,
          city,
          address: `House ${10 + i}, Street ${(i % 9) + 1}, Block ${"ABCDEFG"[i % 7]}`,
        },
        items,
        subtotal,
        discount: 0,
        shippingFee,
        tax: 0,
        total: subtotal + shippingFee,
        paymentMethod,
        paymentStatus: paid ? "paid" : paymentMethod === "safepay" ? "failed" : "unpaid",
        status,
        statusHistory: [
          { status: "pending", note: "Order placed", at: createdAt },
          ...(status !== "pending" ? [{ status, at: createdAt }] : []),
        ],
        courier: ["shipped", "delivered", "returned"].includes(status)
          ? ["TCS", "Leopards", "M&P", "PostEx"][i % 4]
          : undefined,
        trackingNumber: ["shipped", "delivered", "returned"].includes(status) ? `TRK${700000 + i * 13}` : undefined,
        stockDeducted: false,
      });
      await OrderModel.updateOne(
        { _id: order._id },
        { $set: { createdAt, updatedAt: createdAt } },
        { timestamps: false },
      );
      await PaymentModel.create({
        order: order._id,
        provider: paymentMethod,
        amount: order.total,
        status: paid ? "paid" : "pending",
      });
      if (status !== "cancelled" && status !== "returned") {
        for (const it of items) await ProductModel.updateOne({ _id: it.product }, { $inc: { soldCount: it.quantity } });
      }
    }
    console.log("✓ 40 demo orders across the last 60 days");
  }

  const comments = [
    [5, "Superb craftsmanship", "The leather quality is outstanding and they were comfortable from day one."],
    [4, "Great fit", "True to size. Delivery to Karachi took 3 days. Very happy."],
    [5, "Worth every rupee", "Wore them to my brother's walima and got so many compliments."],
    [4, "Lovely finish", "Beautiful colour, slightly stiff for the first week but now perfect."],
  ];
  let reviews = 0;
  for (const [i, p] of products.slice(0, 10).entries()) {
    for (let k = 0; k < 2; k++) {
      const c = customers[(i + k) % customers.length];
      if (await ReviewModel.exists({ product: p._id, user: c._id })) continue;
      const [rating, title, comment] = comments[(i + k) % comments.length];
      await ReviewModel.create({
        product: p._id,
        user: c._id,
        name: c.name,
        rating,
        title,
        comment,
        status: "approved",
        isVerifiedPurchase: k === 0,
      });
      reviews++;
    }
    const agg = await ReviewModel.aggregate([
      { $match: { product: p._id, status: "approved" } },
      { $group: { _id: null, avg: { $avg: "$rating" }, n: { $sum: 1 } } },
    ]);
    await ProductModel.updateOne(
      { _id: p._id },
      { ratingAverage: Math.round((agg[0]?.avg ?? 0) * 10) / 10, ratingCount: agg[0]?.n ?? 0 },
    );
  }
  console.log(`✓ ${reviews} demo reviews, ${customers.length} demo customers (password: Customer!2026)`);
}

async function main() {
  await connectDB();
  if (args.has("--reset")) {
    if (isProd) throw new Error("Refusing to reset a production database");
    await mongoose.connection.dropDatabase();
    console.log("✓ Database dropped");
  }
  await getSettings();
  console.log("✓ Store settings");
  await seedAdmin();
  if (args.has("--sample") || args.has("--demo")) {
    await seedCatalog();
    await seedCoupons();
  }
  if (args.has("--demo")) await seedDemo();
  await mongoose.disconnect();
  console.log("Done.");
}

main().catch(async (e) => {
  console.error(e);
  await mongoose.disconnect();
  process.exit(1);
});
