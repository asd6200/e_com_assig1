const express = require('express');
const Product = require('../models/Product');
const { User } = require('../models/User');
const { Order } = require('../models/Order');
const { authenticate, authorize } = require('../middleware/auth');
const { asyncHandler } = require('../utils/appError');

const router = express.Router();

router.use(authenticate, authorize('admin'));

/**
 * GET /api/admin/dashboard
 * Aggregated metrics, recent orders, and inventory alerts for the Copper Admin Dashboard.
 */
router.get(
  '/dashboard',
  asyncHandler(async (_req, res) => {
    const [
      revenueAgg,
      totalOrders,
      activeProducts,
      totalProducts,
      pendingOrders,
      recentOrders,
      lowStockProducts
    ] = await Promise.all([
      Order.aggregate([
        { $match: { status: { $ne: 'Cancelled' } } },
        { $group: { _id: null, totalRevenue: { $sum: '$totalAmount' } } }
      ]),
      Order.countDocuments(),
      Product.countDocuments({ stock: { $gt: 0 } }),
      Product.countDocuments(),
      Order.countDocuments({ status: 'Pending' }),
      Order.find({})
        .populate('customer', 'name email')
        .sort({ createdAt: -1 })
        .limit(5),
      Product.find({ stock: { $lte: 15 } }).sort({ stock: 1 }).limit(6)
    ]);

    const totalRevenue = revenueAgg[0]?.totalRevenue || 0;

    const inventoryAlerts = lowStockProducts.map((p) => ({
      _id: p._id,
      name: p.name,
      sku: p.sku || `SKU-${p._id.toString().slice(-4).toUpperCase()}`,
      stock: p.stock,
      category: p.category,
      price: p.price,
      level: p.stock <= 5 ? 'Low' : 'Medium'
    }));

    res.status(200).json({
      success: true,
      data: {
        metrics: {
          totalRevenue,
          totalOrders,
          activeProducts,
          totalProducts,
          pendingOrders
        },
        recentOrders,
        inventoryAlerts
      }
    });
  })
);

/**
 * GET /api/admin/customers
 * Lists customers along with their order count and total spend.
 */
router.get(
  '/customers',
  asyncHandler(async (_req, res) => {
    const [customers, orderStats] = await Promise.all([
      User.find({ role: 'customer' }).sort({ createdAt: -1 }),
      Order.aggregate([
        { $match: { status: { $ne: 'Cancelled' } } },
        {
          $group: {
            _id: '$customer',
            orderCount: { $sum: 1 },
            totalSpent: { $sum: '$totalAmount' },
            lastOrderAt: { $max: '$createdAt' }
          }
        }
      ])
    ]);

    const statsMap = new Map(orderStats.map((s) => [s._id.toString(), s]));

    const enriched = customers.map((c) => {
      const stats = statsMap.get(c._id.toString());
      return {
        ...c.toJSON(),
        orderCount: stats?.orderCount || 0,
        totalSpent: stats?.totalSpent || 0,
        lastOrderAt: stats?.lastOrderAt || null
      };
    });

    res.status(200).json({
      success: true,
      data: { customers: enriched }
    });
  })
);

module.exports = router;
