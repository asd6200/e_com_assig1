const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test-jwt-secret';
process.env.NODE_ENV = 'test';

const { createApp } = require('../src/app');
const { User } = require('../src/models/User');
const Product = require('../src/models/Product');
const Cart = require('../src/models/Cart');
const { Order } = require('../src/models/Order');

describe('E-Commerce Backend API', () => {
  let app;
  let mongoServer;
  let adminToken;
  let customerToken;
  let customer2Token;
  let customerId;

  before(async () => {
    if (process.env.TEST_MONGODB_URI) {
      await mongoose.connect(process.env.TEST_MONGODB_URI);
    } else {
      mongoServer = await MongoMemoryServer.create();
      await mongoose.connect(mongoServer.getUri());
    }
    app = createApp();
  });

  after(async () => {
    await mongoose.disconnect();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Product.deleteMany({}),
      Cart.deleteMany({}),
      Order.deleteMany({})
    ]);

    await User.create({
      name: 'Admin User',
      email: 'admin@test.com',
      password: 'Password123!',
      role: 'admin'
    });

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@test.com', password: 'Password123!' });
    adminToken = adminLogin.body.data.token;

    const cust1Reg = await request(app).post('/api/auth/register').send({
      name: 'Customer One',
      email: 'cust1@test.com',
      password: 'Password123!'
    });
    customerToken = cust1Reg.body.data.token;
    customerId = cust1Reg.body.data.user._id;

    const cust2Reg = await request(app).post('/api/auth/register').send({
      name: 'Customer Two',
      email: 'cust2@test.com',
      password: 'Password123!'
    });
    customer2Token = cust2Reg.body.data.token;
  });

  describe('Authentication & Roles', () => {
    it('hashes passwords with bcrypt and rejects duplicate emails', async () => {
      const userDoc = await User.findOne({ email: 'cust1@test.com' }).select('+password');
      assert.ok(userDoc);
      assert.notEqual(userDoc.password, 'Password123!');
      assert.ok(userDoc.password.startsWith('$2'));

      const dupRes = await request(app).post('/api/auth/register').send({
        name: 'Dup',
        email: 'cust1@test.com',
        password: 'Password123!'
      });
      assert.equal(dupRes.status, 409);
    });

    it('prevents unauthenticated admin privilege escalation on register', async () => {
      const res = await request(app).post('/api/auth/register').send({
        name: 'Hacker',
        email: 'hacker@test.com',
        password: 'Password123!',
        role: 'admin'
      });
      assert.equal(res.status, 403);
    });

    it('logs in with valid credentials and returns profile on /me', async () => {
      const loginRes = await request(app).post('/api/auth/login').send({
        email: 'cust1@test.com',
        password: 'Password123!'
      });
      assert.equal(loginRes.status, 200);
      assert.ok(loginRes.body.data.token);
      assert.equal(loginRes.body.data.user.password, undefined);

      const meRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${loginRes.body.data.token}`);
      assert.equal(meRes.status, 200);
      assert.equal(meRes.body.data.user.email, 'cust1@test.com');
      assert.equal(meRes.body.data.user.role, 'customer');
    });
  });

  describe('Product Management', () => {
    it('allows admin to create, update, and delete products while blocking customers', async () => {
      const payload = {
        name: 'Wireless Earbuds',
        description: 'ANC wireless earbuds',
        price: 1299,
        category: 'Audio',
        stock: 10,
        imageUrl: 'https://example.com/earbuds.jpg'
      };

      const custCreate = await request(app)
        .post('/api/products')
        .set('Authorization', `Bearer ${customerToken}`)
        .send(payload);
      assert.equal(custCreate.status, 403);

      const adminCreate = await request(app)
        .post('/api/products')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(payload);
      assert.equal(adminCreate.status, 201);
      const productId = adminCreate.body.data.product._id;

      const updateRes = await request(app)
        .patch(`/api/products/${productId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ price: 1199, stock: 15 });
      assert.equal(updateRes.status, 200);
      assert.equal(updateRes.body.data.product.price, 1199);
      assert.equal(updateRes.body.data.product.stock, 15);

      const detailRes = await request(app).get(`/api/products/${productId}`);
      assert.equal(detailRes.status, 200);
      assert.equal(detailRes.body.data.product.name, 'Wireless Earbuds');

      const delRes = await request(app)
        .delete(`/api/products/${productId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      assert.equal(delRes.status, 200);

      const missingRes = await request(app).get(`/api/products/${productId}`);
      assert.equal(missingRes.status, 404);
    });

    it('supports searching and filtering by category and price range', async () => {
      await Product.insertMany([
        {
          name: 'Wireless Earbuds',
          description: 'Bluetooth audio',
          price: 1299,
          category: 'Audio',
          stock: 10,
          imageUrl: 'https://example.com/1.jpg'
        },
        {
          name: 'USB-C Hub',
          description: '7-in-1 adapter',
          price: 899,
          category: 'Accessories',
          stock: 8,
          imageUrl: 'https://example.com/2.jpg'
        },
        {
          name: 'Studio Headphones',
          description: 'Over-ear monitor audio',
          price: 4999,
          category: 'Audio',
          stock: 5,
          imageUrl: 'https://example.com/3.jpg'
        }
      ]);

      const searchRes = await request(app).get('/api/products?search=earbuds');
      assert.equal(searchRes.status, 200);
      assert.equal(searchRes.body.data.products.length, 1);
      assert.equal(searchRes.body.data.products[0].name, 'Wireless Earbuds');

      const filterRes = await request(app).get(
        '/api/products?category=audio&minPrice=1000&maxPrice=2000'
      );
      assert.equal(filterRes.status, 200);
      assert.equal(filterRes.body.data.products.length, 1);
      assert.equal(filterRes.body.data.products[0].name, 'Wireless Earbuds');
    });
  });

  describe('Shopping Cart & Order Flow', () => {
    it('manages cart items, calculates totals on server, places order, reduces stock, and updates status', async () => {
      const p1 = await Product.create({
        name: 'Wireless Earbuds',
        description: 'ANC earbuds',
        price: 1299,
        category: 'Audio',
        stock: 5,
        imageUrl: 'https://example.com/1.jpg'
      });
      const p2 = await Product.create({
        name: 'Phone Stand',
        description: 'Metal stand',
        price: 349,
        category: 'Accessories',
        stock: 10,
        imageUrl: 'https://example.com/2.jpg'
      });

      // Add items
      const add1 = await request(app)
        .post('/api/cart')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ productId: p1._id.toString(), quantity: 2 });
      assert.equal(add1.status, 200);

      const add2 = await request(app)
        .post('/api/cart')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ productId: p2._id.toString(), quantity: 3 });
      assert.equal(add2.status, 200);

      // Update quantity
      const updateQty = await request(app)
        .patch(`/api/cart/${p2._id.toString()}`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ quantity: 1 });
      assert.equal(updateQty.status, 200);
      assert.equal(updateQty.body.data.cart.totalItems, 3);
      assert.equal(updateQty.body.data.cart.totalAmount, 2 * 1299 + 349);

      // Reject exceeding stock
      const overStock = await request(app)
        .patch(`/api/cart/${p1._id.toString()}`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ quantity: 99 });
      assert.equal(overStock.status, 400);

      // Remove second item
      const removeRes = await request(app)
        .delete(`/api/cart/${p2._id.toString()}`)
        .set('Authorization', `Bearer ${customerToken}`);
      assert.equal(removeRes.status, 200);
      assert.equal(removeRes.body.data.cart.items.length, 1);

      // View cart
      const viewCart = await request(app)
        .get('/api/cart')
        .set('Authorization', `Bearer ${customerToken}`);
      assert.equal(viewCart.status, 200);
      assert.equal(viewCart.body.data.cart.totalAmount, 2598);

      // Place order
      const orderRes = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          shippingAddress: {
            street: '123 MG Road',
            city: 'Bengaluru',
            country: 'India'
          }
        });
      assert.equal(orderRes.status, 201);
      const order = orderRes.body.data.order;
      assert.equal(order.customer, customerId);
      assert.equal(order.totalAmount, 2598);
      assert.equal(order.status, 'Pending');
      assert.equal(order.items.length, 1);
      assert.equal(order.items[0].quantity, 2);

      // Verify inventory reduced
      const updatedP1 = await Product.findById(p1._id);
      assert.equal(updatedP1.stock, 3);

      // Verify cart cleared
      const postOrderCart = await request(app)
        .get('/api/cart')
        .set('Authorization', `Bearer ${customerToken}`);
      assert.equal(postOrderCart.body.data.cart.items.length, 0);

      // Customer views own orders
      const myOrders = await request(app)
        .get('/api/orders/my-orders')
        .set('Authorization', `Bearer ${customerToken}`);
      assert.equal(myOrders.status, 200);
      assert.equal(myOrders.body.data.orders.length, 1);

      // Another customer cannot view someone else's order
      const otherOrderRes = await request(app)
        .get(`/api/orders/${order._id}`)
        .set('Authorization', `Bearer ${customer2Token}`);
      assert.equal(otherOrderRes.status, 403);

      // Customer cannot update order status
      const custPatchStatus = await request(app)
        .patch(`/api/orders/${order._id}/status`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ status: 'Shipped' });
      assert.equal(custPatchStatus.status, 403);

      // Admin updates order status
      const adminProcessing = await request(app)
        .patch(`/api/orders/${order._id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'Processing' });
      assert.equal(adminProcessing.status, 200);
      assert.equal(adminProcessing.body.data.order.status, 'Processing');

      const adminShipped = await request(app)
        .patch(`/api/orders/${order._id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'Shipped' });
      assert.equal(adminShipped.status, 200);
      assert.equal(adminShipped.body.data.order.status, 'Shipped');

      const adminDelivered = await request(app)
        .patch(`/api/orders/${order._id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'Delivered' });
      assert.equal(adminDelivered.status, 200);
      assert.equal(adminDelivered.body.data.order.status, 'Delivered');
    });

    it('blocks order placement when stock becomes insufficient and keeps inventory intact', async () => {
      const p1 = await Product.create({
        name: 'Limited Item',
        description: 'Low stock item',
        price: 500,
        category: 'Accessories',
        stock: 3,
        imageUrl: 'https://example.com/limited.jpg'
      });

      await request(app)
        .post('/api/cart')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ productId: p1._id.toString(), quantity: 3 });

      // Simulate stock dropping before checkout
      await Product.findByIdAndUpdate(p1._id, { stock: 1 });

      const orderRes = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({});
      assert.equal(orderRes.status, 400);

      const refreshedP1 = await Product.findById(p1._id);
      assert.equal(refreshedP1.stock, 1);
    });
  });

  describe('Copper Admin Dashboard & Static UI', () => {
    it('serves the Copper web UI and returns admin dashboard metrics and customer stats', async () => {
      const htmlRes = await request(app).get('/');
      assert.equal(htmlRes.status, 200);
      assert.match(htmlRes.text, /Copper/);

      const lowProd = await Product.create({
        name: 'Wireless Earbuds',
        description: 'Low stock item',
        price: 1299,
        category: 'Audio',
        stock: 3,
        sku: 'SKU-0041',
        imageUrl: 'https://example.com/earbuds.jpg'
      });

      await request(app)
        .post('/api/cart')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ productId: lowProd._id.toString(), quantity: 1 });

      await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({});

      const custDenied = await request(app)
        .get('/api/admin/dashboard')
        .set('Authorization', `Bearer ${customerToken}`);
      assert.equal(custDenied.status, 403);

      const dashRes = await request(app)
        .get('/api/admin/dashboard')
        .set('Authorization', `Bearer ${adminToken}`);
      assert.equal(dashRes.status, 200);
      assert.equal(dashRes.body.data.metrics.totalRevenue, 1299);
      assert.equal(dashRes.body.data.metrics.totalOrders, 1);
      assert.equal(dashRes.body.data.metrics.pendingOrders, 1);
      assert.equal(dashRes.body.data.inventoryAlerts.length, 1);
      assert.equal(dashRes.body.data.inventoryAlerts[0].level, 'Low');

      const custRes = await request(app)
        .get('/api/admin/customers')
        .set('Authorization', `Bearer ${adminToken}`);
      assert.equal(custRes.status, 200);
      assert.equal(custRes.body.data.customers.length, 2);
    });
  });
});
