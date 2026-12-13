import { OrderModel, ProductModel, UserModel, getSettings } from "../models/index.js";

/** Orders that count toward revenue: not cancelled/returned, and paid if paid online. */
const revenueMatch = {
  status: { $nin: ["cancelled", "returned"] },
  $or: [{ paymentMethod: "cod" }, { paymentStatus: "paid" }],
};

export async function getDashboardStats(from, to) {
  const inRange = { createdAt: { $gte: from, $lte: to } };
  const settings = await getSettings();
  const threshold = settings.lowStockThreshold;

  // Bucket by day for short ranges, by month for long ones.
  const days = (to.getTime() - from.getTime()) / 86_400_000;
  const unit = days > 92 ? "month" : "day";
  const fmt = unit === "month" ? "%Y-%m" : "%Y-%m-%d";

  const [
    revenueAgg,
    statusAgg,
    paymentAgg,
    series,
    bestSellers,
    recentOrders,
    totalCustomers,
    totalProducts,
    lowStock,
  ] = await Promise.all([
    OrderModel.aggregate([
      { $match: { ...inRange, ...revenueMatch } },
      { $group: { _id: null, revenue: { $sum: "$total" }, count: { $sum: 1 } } },
    ]),
    OrderModel.aggregate([{ $match: inRange }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
    OrderModel.aggregate([
      { $match: { ...inRange, status: { $nin: ["cancelled", "returned"] } } },
      { $group: { _id: "$paymentMethod", count: { $sum: 1 }, revenue: { $sum: "$total" } } },
    ]),
    OrderModel.aggregate([
      { $match: { ...inRange, ...revenueMatch } },
      {
        $group: {
          _id: { $dateToString: { format: fmt, date: "$createdAt", timezone: "Asia/Karachi" } },
          revenue: { $sum: "$total" },
          orders: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    OrderModel.aggregate([
      { $match: { ...inRange, status: { $nin: ["cancelled", "returned"] } } },
      { $unwind: "$items" },
      {
        $group: {
          _id: "$items.product",
          name: { $first: "$items.name" },
          image: { $first: "$items.image" },
          quantity: { $sum: "$items.quantity" },
          revenue: { $sum: "$items.lineTotal" },
        },
      },
      { $sort: { quantity: -1 } },
      { $limit: 5 },
    ]),
    OrderModel.find(inRange)
      .sort({ createdAt: -1 })
      .limit(8)
      .select("orderNumber customer total status paymentStatus createdAt")
      .lean(),
    UserModel.countDocuments({ role: "customer" }),
    ProductModel.countDocuments({}),
    ProductModel.aggregate([
      { $unwind: "$variants" },
      { $match: { "variants.stock": { $lte: threshold } } },
      { $project: { name: 1, sku: 1, size: "$variants.size", stock: "$variants.stock" } },
      { $sort: { stock: 1 } },
      { $limit: 20 },
    ]),
  ]);

  // Fill empty buckets so charts show continuous ranges.
  const seriesMap = new Map(series.map((s) => [s._id, s]));
  const revenueSeries = [];
  const cursor = new Date(from);
  const key = (d) => {
    const pk = new Date(d.getTime() + 5 * 3_600_000); // Asia/Karachi is UTC+5, no DST
    const iso = pk.toISOString();
    return unit === "month" ? iso.slice(0, 7) : iso.slice(0, 10);
  };
  let guard = 0;
  while (cursor <= to && guard++ < 400) {
    const k = key(cursor);
    if (!revenueSeries.length || revenueSeries[revenueSeries.length - 1].date !== k) {
      const s = seriesMap.get(k);
      revenueSeries.push({ date: k, revenue: s?.revenue ?? 0, orders: s?.orders ?? 0 });
    }
    if (unit === "month") cursor.setMonth(cursor.getMonth() + 1, 1);
    else cursor.setDate(cursor.getDate() + 1);
  }

  const statusCount = (s) => statusAgg.find((x) => x._id === s)?.count ?? 0;
  const totalOrders = statusAgg.reduce((s, x) => s + x.count, 0);
  const totalRevenue = revenueAgg[0]?.revenue ?? 0;
  const revenueOrders = revenueAgg[0]?.count ?? 0;

  return {
    range: { from: from.toISOString(), to: to.toISOString() },
    totalRevenue,
    totalOrders,
    pendingOrders: statusCount("pending"),
    completedOrders: statusCount("delivered"),
    cancelledOrders: statusCount("cancelled"),
    totalCustomers,
    totalProducts,
    lowStockProducts: lowStock.map((p) => ({
      ...p,
      _id: String(p._id),
    })),
    recentOrders: recentOrders.map((o) => ({ ...o, _id: String(o._id), createdAt: o.createdAt.toISOString() })),
    bestSellers: bestSellers.map((b) => ({ ...b, _id: String(b._id) })),
    revenueSeries,
    statusBreakdown: statusAgg.map((s) => ({ status: s._id, count: s.count })),
    paymentBreakdown: paymentAgg.map((p) => ({
      method: p._id,
      count: p.count,
      revenue: p.revenue,
    })),
    averageOrderValue: revenueOrders ? Math.round(totalRevenue / revenueOrders) : 0,
  };
}
