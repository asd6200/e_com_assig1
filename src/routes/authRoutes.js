const express = require('express');
const { User, USER_ROLES } = require('../models/User');
const { authenticate, authorize, signToken } = require('../middleware/auth');
const { AppError, asyncHandler } = require('../utils/appError');

const router = express.Router();

/**
 * POST /api/auth/register
 * Public customer registration. Admin creation requires a matching ADMIN_REGISTRATION_SECRET
 * when configured, or promotion by an existing admin.
 */
router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const { name, email, password, role, adminSecret } = req.body;

    if (!name || !email || !password) {
      throw new AppError('Name, email, and password are required.', 400);
    }

    let assignedRole = 'customer';
    if (role !== undefined) {
      if (!USER_ROLES.includes(role)) {
        throw new AppError(`Invalid role. Allowed roles: ${USER_ROLES.join(', ')}.`, 400);
      }
      if (role === 'admin') {
        const configuredSecret = process.env.ADMIN_REGISTRATION_SECRET;
        if (!configuredSecret || adminSecret !== configuredSecret) {
          throw new AppError('Admin registration is restricted.', 403);
        }
        assignedRole = 'admin';
      }
    }

    const existingUser = await User.findOne({ email: email.toLowerCase().trim() });
    if (existingUser) {
      throw new AppError('An account with this email already exists.', 409);
    }

    const user = await User.create({
      name,
      email,
      password,
      role: assignedRole
    });

    const token = signToken(user);

    res.status(201).json({
      success: true,
      message: 'User registered successfully.',
      data: {
        user,
        token
      }
    });
  })
);

/**
 * POST /api/auth/login
 */
router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
      throw new AppError('Email and password are required.', 400);
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() }).select('+password');
    if (!user) {
      throw new AppError('Invalid email or password.', 401);
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      throw new AppError('Invalid email or password.', 401);
    }

    const token = signToken(user);

    res.status(200).json({
      success: true,
      message: 'Login successful.',
      data: {
        user: user.toJSON(),
        token
      }
    });
  })
);

/**
 * GET /api/auth/me
 */
router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    res.status(200).json({
      success: true,
      data: { user: req.user }
    });
  })
);

/**
 * PATCH /api/auth/users/:id/role (Admin only)
 */
router.patch(
  '/users/:id/role',
  authenticate,
  authorize('admin'),
  asyncHandler(async (req, res) => {
    const { role } = req.body;
    if (!role || !USER_ROLES.includes(role)) {
      throw new AppError(`Role must be one of: ${USER_ROLES.join(', ')}.`, 400);
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.params.id,
      { role },
      { new: true, runValidators: true }
    );

    if (!updatedUser) {
      throw new AppError('User not found.', 404);
    }

    res.status(200).json({
      success: true,
      message: 'User role updated.',
      data: { user: updatedUser }
    });
  })
);

module.exports = router;
