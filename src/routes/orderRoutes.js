const express = require('express');
const Cart = require('../models/Cart');
const Product = require('../models/Product');
const { Order, ORDER_STATUSES } = require('../models/Order');
const { authenticate, authorize } = require('../middleware/auth');
const { AppError, asyncHandler } = require('../utils/appError');

const router = express.Router();

function roundCurrency(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

async function rollbackStock(decrementedItems) {
  await Promise.all(
    decrementedItems.map(({ productId, quantity }) =>
      Product.updateOne({ _id: productId }, { $inc: { stock: quantity } })
    )
  );
}

router.use(authenticate);

/**
 * POST /api/orders
 * Place an order from the authenticated user's cart, verify stock, and reduce inventory.
 */
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const cart = await Cart.findOne({ user: req.user._id }).populate('items.product');

    if (!cart || cart.items.length === 0) {
      throw new AppError('Your cart is empty.', 400);
    }

    // Pre-check all products exist and have enough stock
    for (const item of cart.items) {
      if (!item.product) {
        throw new AppError('One or more products in your cart are no longer available.', 400);
      }
      if (item.product.stock < item.quantity) {
        throw new AppError(
          `Insufficient stock for "${item.product.name}". Available: ${item.product.stock}, requested: ${item.quantity}.`,
          400
        );
      }
    }

    // Atomically decrement inventory for each item; roll back if any concurrent update fails
    const decremented = [];
    const orderItems = [];
    let totalAmount = 0;

    try {
      for (const item of cart.items) {
        const updatedProduct = await Product.findOneAndUpdate(
          { _id: item.product._id, stock: { $gte: item.quantity } },
          { $inc: { stock: -item.quantity } },
          { new: true }
        );

        if (!updatedProduct) {
          throw new AppError(
            `Insufficient stock for "${item.product.name}". Please review your cart.`,
            409
          );
        }

        decremented.push({ productId: updatedProduct._id, quantity: item.quantity });

        const subtotal = roundCurrency(updatedProduct.price * item.quantity);
        totalAmount += subtotal;

        orderItems.push({
          product: updatedProduct._id,
          name: updatedProduct.name,
          price: updatedProduct.price,
          quantity: item.quantity,
          imageUrl: updatedProduct.imageUrl,
          subtotal
        });
      }

      const orderPayload = {
        customer: req.user._id,
        items: orderItems,
        totalAmount: roundCurrency(totalAmount),
        status: 'Pending'
      };

      if (req.body.shippingAddress && typeof req.body.shippingAddress === 'object') {
        orderPayload.shippingAddress = req.body.shippingAddress;
      }

      const order = await Order.create(orderPayload);

      // Clear cart after order is successfully saved
      cart.items = [];
      await cart.save();

      res.status(201).json({
        success: true,
        message: 'Order placed successfully.',
        data: { order }
      });
    } catch (error) {
      if (decremented.length > 0) {
        await rollbackStock(decremented);
      }
      throw error;
    }
  })
);

/**
 * GET /api/orders/my-orders
 * View the authenticated customer's own orders.
 */
router.get(
  '/my-orders',
  asyncHandler(async (req, res) => {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const filter = { customer: req.user._id };

    const [orders, total] = await Promise.all([
      Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      Order.countDocuments(filter)
    ]);

    res.status(200).json({
      success: true,
      data: {
        orders,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit) || 1
        }
      }
    });
  })
);

/**
 * GET /api/orders (Admin only)
 * View all orders with optional status filter.
 */
router.get(
  '/',
  authorize('admin'),
  asyncHandler(async (req, res) => {
    const { status, page = '1', limit = '20' } = req.query;
    const filter = {};

    if (status) {
      if (!ORDER_STATUSES.includes(status)) {
        throw new AppError(
          `Invalid status filter. Allowed statuses: ${ORDER_STATUSES.join(', ')}.`,
          400
        );
      }
      filter.status = status;
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const skip = (pageNum - 1) * limitNum;

    const [orders, total] = await Promise.all([
      Order.find(filter)
        .populate('customer', 'name email role')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum),
      Order.countDocuments(filter)
    ]);

    res.status(200).json({
      success: true,
      data: {
        orders,
        pagination: {
          total,
          page: pageNum,
          limit: limitNum,
          totalPages: Math.ceil(total / limitNum) || 1
        }
      }
    });
  })
);

/**
 * GET /api/orders/:id
 * View single order details (customer owns the order or admin).
 */
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.id).populate('customer', 'name email role');
    if (!order) {
      throw new AppError('Order not found.', 404);
    }

    const isOwner = order.customer._id.toString() === req.user._id.toString();
    if (!isOwner && req.user.role !== 'admin') {
      throw new AppError('Access denied. You can only view your own orders.', 403);
    }

    res.status(200).json({
      success: true,
      data: { order }
    });
  })
);

/**
 * PATCH /api/orders/:id/status (Admin only)
 * Update order status (Pending, Processing, Shipped, Delivered, Cancelled).
 */
router.patch(
  '/:id/status',
  authorize('admin'),
  asyncHandler(async (req, res) => {
    const { status } = req.body;
    if (!status || !ORDER_STATUSES.includes(status)) {
      throw new AppError(
        `Invalid order status. Allowed statuses: ${ORDER_STATUSES.join(', ')}.`,
        400
      );
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      throw new AppError('Order not found.', 404);
    }

    if (order.status === 'Cancelled' && status !== 'Cancelled') {
      throw new AppError('Cannot change status of an already cancelled order.', 400);
    }

    // Restore stock when transitioning a non-cancelled order to Cancelled
    if (status === 'Cancelled' && order.status !== 'Cancelled') {
      await Promise.all(
        order.items.map((item) =>
          Product.updateOne({ _id: item.product }, { $inc: { stock: item.quantity } })
        )
      );
    }

    order.status = status;
    await order.save();

    res.status(200).json({
      success: true,
      message: `Order status updated to ${status}.`,
      data: { order }
    });
  })
);

module.exports = router;
