const express = require('express');
const Product = require('../models/Product');
const { authenticate, authorize } = require('../middleware/auth');
const { AppError, asyncHandler } = require('../utils/appError');

const router = express.Router();

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function pickProductFields(body) {
  const fields = {};
  const allowed = ['name', 'description', 'price', 'category', 'stock', 'imageUrl', 'sku'];
  for (const key of allowed) {
    if (body[key] !== undefined) {
      fields[key] = body[key];
    }
  }
  return fields;
}

/**
 * GET /api/products
 * List, search, filter (category, minPrice, maxPrice, inStock), sort, and paginate products.
 */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const {
      search,
      q,
      category,
      minPrice,
      maxPrice,
      inStock,
      sort = 'newest',
      page = '1',
      limit = '20'
    } = req.query;

    const filter = {};

    const searchTerm = (search || q || '').trim();
    if (searchTerm) {
      const regex = new RegExp(escapeRegex(searchTerm), 'i');
      filter.$or = [{ name: regex }, { description: regex }, { category: regex }];
    }

    if (category && category.trim()) {
      filter.category = new RegExp(`^${escapeRegex(category.trim())}$`, 'i');
    }

    if (minPrice !== undefined || maxPrice !== undefined) {
      filter.price = {};
      if (minPrice !== undefined && minPrice !== '') {
        const parsedMin = Number(minPrice);
        if (Number.isNaN(parsedMin) || parsedMin < 0) {
          throw new AppError('minPrice must be a non-negative number.', 400);
        }
        filter.price.$gte = parsedMin;
      }
      if (maxPrice !== undefined && maxPrice !== '') {
        const parsedMax = Number(maxPrice);
        if (Number.isNaN(parsedMax) || parsedMax < 0) {
          throw new AppError('maxPrice must be a non-negative number.', 400);
        }
        filter.price.$lte = parsedMax;
      }
      if (
        filter.price.$gte !== undefined &&
        filter.price.$lte !== undefined &&
        filter.price.$gte > filter.price.$lte
      ) {
        throw new AppError('minPrice cannot be greater than maxPrice.', 400);
      }
    }

    if (inStock === 'true') {
      filter.stock = { $gt: 0 };
    }

    const sortOptions = {
      newest: { createdAt: -1 },
      oldest: { createdAt: 1 },
      price_asc: { price: 1 },
      price_desc: { price: -1 },
      name_asc: { name: 1 }
    };
    const sortQuery = sortOptions[sort] || sortOptions.newest;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const skip = (pageNum - 1) * limitNum;

    const [products, total] = await Promise.all([
      Product.find(filter).sort(sortQuery).skip(skip).limit(limitNum),
      Product.countDocuments(filter)
    ]);

    res.status(200).json({
      success: true,
      data: {
        products,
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
 * GET /api/products/:id
 */
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const product = await Product.findById(req.params.id);
    if (!product) {
      throw new AppError('Product not found.', 404);
    }

    res.status(200).json({
      success: true,
      data: { product }
    });
  })
);

/**
 * POST /api/products (Admin only)
 */
router.post(
  '/',
  authenticate,
  authorize('admin'),
  asyncHandler(async (req, res) => {
    const payload = pickProductFields(req.body);
    const product = await Product.create(payload);

    res.status(201).json({
      success: true,
      message: 'Product created successfully.',
      data: { product }
    });
  })
);

/**
 * PUT /api/products/:id (Admin only)
 */
router.put(
  '/:id',
  authenticate,
  authorize('admin'),
  asyncHandler(async (req, res) => {
    const updates = pickProductFields(req.body);
    if (Object.keys(updates).length === 0) {
      throw new AppError('No valid product fields provided for update.', 400);
    }

    const product = await Product.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true
    });

    if (!product) {
      throw new AppError('Product not found.', 404);
    }

    res.status(200).json({
      success: true,
      message: 'Product updated successfully.',
      data: { product }
    });
  })
);

/**
 * PATCH /api/products/:id (Admin only)
 */
router.patch(
  '/:id',
  authenticate,
  authorize('admin'),
  asyncHandler(async (req, res) => {
    const updates = pickProductFields(req.body);
    if (Object.keys(updates).length === 0) {
      throw new AppError('No valid product fields provided for update.', 400);
    }

    const product = await Product.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true
    });

    if (!product) {
      throw new AppError('Product not found.', 404);
    }

    res.status(200).json({
      success: true,
      message: 'Product updated successfully.',
      data: { product }
    });
  })
);

/**
 * DELETE /api/products/:id (Admin only)
 */
router.delete(
  '/:id',
  authenticate,
  authorize('admin'),
  asyncHandler(async (req, res) => {
    const product = await Product.findByIdAndDelete(req.params.id);
    if (!product) {
      throw new AppError('Product not found.', 404);
    }

    res.status(200).json({
      success: true,
      message: 'Product deleted successfully.',
      data: { product }
    });
  })
);

module.exports = router;
