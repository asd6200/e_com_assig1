const express = require('express');
const Cart = require('../models/Cart');
const Product = require('../models/Product');
const { authenticate } = require('../middleware/auth');
const { AppError, asyncHandler } = require('../utils/appError');

const router = express.Router();

function roundCurrency(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

async function formatCartResponse(cart) {
  if (!cart) {
    return {
      items: [],
      totalItems: 0,
      totalAmount: 0
    };
  }

  await cart.populate('items.product');

  // Remove orphaned references if a product was deleted by an admin
  const validItems = cart.items.filter((item) => item.product !== null);
  if (validItems.length !== cart.items.length) {
    cart.items = validItems.map((item) => ({
      product: item.product._id,
      quantity: item.quantity
    }));
    await cart.save();
    await cart.populate('items.product');
  }

  let totalItems = 0;
  let totalAmount = 0;

  const formattedItems = cart.items.map((item) => {
    const prod = item.product;
    const subtotal = roundCurrency(prod.price * item.quantity);
    totalItems += item.quantity;
    totalAmount += subtotal;

    return {
      product: {
        _id: prod._id,
        name: prod.name,
        price: prod.price,
        category: prod.category,
        stock: prod.stock,
        imageUrl: prod.imageUrl
      },
      quantity: item.quantity,
      unitPrice: prod.price,
      subtotal
    };
  });

  return {
    _id: cart._id,
    user: cart.user,
    items: formattedItems,
    totalItems,
    totalAmount: roundCurrency(totalAmount),
    updatedAt: cart.updatedAt
  };
}

function parsePositiveInteger(value, fieldName, allowZero = false) {
  const num = Number(value);
  if (!Number.isInteger(num) || (allowZero ? num < 0 : num < 1)) {
    throw new AppError(
      `${fieldName} must be an integer ${allowZero ? 'greater than or equal to 0' : 'greater than 0'}.`,
      400
    );
  }
  return num;
}

router.use(authenticate);

/**
 * GET /api/cart
 * View current user's cart with server-calculated totals.
 */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const cart = await Cart.findOne({ user: req.user._id });
    const data = await formatCartResponse(cart);

    res.status(200).json({
      success: true,
      data: { cart: data }
    });
  })
);

/**
 * POST /api/cart
 * Add item to cart or increment quantity.
 */
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { productId, quantity = 1 } = req.body;
    if (!productId) {
      throw new AppError('productId is required.', 400);
    }

    const qtyToAdd = parsePositiveInteger(quantity, 'quantity', false);

    const product = await Product.findById(productId);
    if (!product) {
      throw new AppError('Product not found.', 404);
    }

    let cart = await Cart.findOne({ user: req.user._id });
    if (!cart) {
      cart = new Cart({ user: req.user._id, items: [] });
    }

    const existingItem = cart.items.find(
      (item) => item.product.toString() === product._id.toString()
    );
    const newQuantity = (existingItem ? existingItem.quantity : 0) + qtyToAdd;

    if (newQuantity > product.stock) {
      throw new AppError(
        `Insufficient stock for "${product.name}". Available: ${product.stock}, requested: ${newQuantity}.`,
        400
      );
    }

    if (existingItem) {
      existingItem.quantity = newQuantity;
    } else {
      cart.items.push({ product: product._id, quantity: newQuantity });
    }

    await cart.save();
    const data = await formatCartResponse(cart);

    res.status(200).json({
      success: true,
      message: 'Item added to cart.',
      data: { cart: data }
    });
  })
);

async function handleQuantityUpdate(userId, productId, rawQuantity) {
  if (!productId) {
    throw new AppError('productId is required.', 400);
  }
  if (rawQuantity === undefined) {
    throw new AppError('quantity is required.', 400);
  }

  const quantity = parsePositiveInteger(rawQuantity, 'quantity', true);

  const cart = await Cart.findOne({ user: userId });
  if (!cart) {
    throw new AppError('Cart not found.', 404);
  }

  const itemIndex = cart.items.findIndex(
    (item) => item.product.toString() === productId.toString()
  );
  if (itemIndex === -1) {
    throw new AppError('Item not found in cart.', 404);
  }

  if (quantity === 0) {
    cart.items.splice(itemIndex, 1);
  } else {
    const product = await Product.findById(productId);
    if (!product) {
      throw new AppError('Product not found.', 404);
    }
    if (quantity > product.stock) {
      throw new AppError(
        `Insufficient stock for "${product.name}". Available: ${product.stock}, requested: ${quantity}.`,
        400
      );
    }
    cart.items[itemIndex].quantity = quantity;
  }

  await cart.save();
  return formatCartResponse(cart);
}

/**
 * PATCH /api/cart
 * Update item quantity using { productId, quantity } in body.
 */
router.patch(
  '/',
  asyncHandler(async (req, res) => {
    const data = await handleQuantityUpdate(req.user._id, req.body.productId, req.body.quantity);
    res.status(200).json({
      success: true,
      message: 'Cart updated.',
      data: { cart: data }
    });
  })
);

/**
 * PATCH /api/cart/:productId
 * Change quantity of a specific product in cart (quantity 0 removes item).
 */
router.patch(
  '/:productId',
  asyncHandler(async (req, res) => {
    const data = await handleQuantityUpdate(req.user._id, req.params.productId, req.body.quantity);
    res.status(200).json({
      success: true,
      message: 'Cart updated.',
      data: { cart: data }
    });
  })
);

/**
 * PUT /api/cart/:productId
 * Alias for changing quantity of a specific product in cart.
 */
router.put(
  '/:productId',
  asyncHandler(async (req, res) => {
    const data = await handleQuantityUpdate(req.user._id, req.params.productId, req.body.quantity);
    res.status(200).json({
      success: true,
      message: 'Cart updated.',
      data: { cart: data }
    });
  })
);

/**
 * DELETE /api/cart/:productId
 * Remove a specific item from the cart.
 */
router.delete(
  '/:productId',
  asyncHandler(async (req, res) => {
    const cart = await Cart.findOne({ user: req.user._id });
    if (!cart) {
      throw new AppError('Cart not found.', 404);
    }

    const initialLength = cart.items.length;
    cart.items = cart.items.filter(
      (item) => item.product.toString() !== req.params.productId.toString()
    );

    if (cart.items.length === initialLength) {
      throw new AppError('Item not found in cart.', 404);
    }

    await cart.save();
    const data = await formatCartResponse(cart);

    res.status(200).json({
      success: true,
      message: 'Item removed from cart.',
      data: { cart: data }
    });
  })
);

/**
 * DELETE /api/cart
 * Clear all items from the cart.
 */
router.delete(
  '/',
  asyncHandler(async (req, res) => {
    const cart = await Cart.findOne({ user: req.user._id });
    if (cart) {
      cart.items = [];
      await cart.save();
    }

    const data = await formatCartResponse(cart);
    res.status(200).json({
      success: true,
      message: 'Cart cleared.',
      data: { cart: data }
    });
  })
);

module.exports = router;
