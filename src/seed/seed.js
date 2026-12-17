require('dotenv').config();

const mongoose = require('mongoose');
const { connectDB } = require('../config/db');
const { User } = require('../models/User');
const Product = require('../models/Product');
const Cart = require('../models/Cart');
const { Order } = require('../models/Order');

const SAMPLE_PRODUCTS = [
  {
    name: 'Wireless Earbuds',
    description: 'True wireless Bluetooth 5.3 earbuds with active noise cancellation and 30-hour charging case.',
    price: 1299,
    category: 'Audio',
    stock: 3,
    imageUrl: 'https://images.unsplash.com/photo-1590658268037-6bf12165a8df?w=600',
    sku: 'SKU-0041'
  },
  {
    name: 'USB-C Hub 7-in-1',
    description: 'Aluminum multiport USB-C adapter with 4K HDMI, 100W PD charging, SD/TF reader, and 3x USB 3.0.',
    price: 899,
    category: 'Accessories',
    stock: 8,
    imageUrl: 'https://images.unsplash.com/photo-1625723044792-44de16ccb4e9?w=600',
    sku: 'SKU-0078'
  },
  {
    name: 'Laptop Stand',
    description: 'Ergonomic foldable aluminum laptop stand with 6 adjustable height angles.',
    price: 1499,
    category: 'Workspace',
    stock: 2,
    imageUrl: 'https://images.unsplash.com/photo-1527864550417-7fd91fc51a46?w=600',
    sku: 'SKU-0023'
  },
  {
    name: 'HDMI Cable 2m',
    description: 'Braided high-speed HDMI 2.1 cable supporting 4K 120Hz and 8K 60Hz output.',
    price: 399,
    category: 'Cables',
    stock: 12,
    imageUrl: 'https://images.unsplash.com/photo-1558618666-fcd25c85cd64?w=600',
    sku: 'SKU-0055'
  },
  {
    name: 'Phone Stand',
    description: 'Weighted desk phone holder compatible with iOS and Android smartphones.',
    price: 349,
    category: 'Accessories',
    stock: 30,
    imageUrl: 'https://images.unsplash.com/photo-1586953208448-b95a79798f07?w=600',
    sku: 'SKU-0019'
  },
  {
    name: 'Laptop Sleeve',
    description: 'Water-resistant neoprene 14-inch laptop sleeve with soft fleece interior.',
    price: 599,
    category: 'Bags',
    stock: 20,
    imageUrl: 'https://images.unsplash.com/photo-1548036328-c9fa89d128fa?w=600',
    sku: 'SKU-0032'
  },
  {
    name: 'Mouse Pad XL',
    description: 'Extended micro-weave desk mat with stitched edges and non-slip rubber base.',
    price: 249,
    category: 'Workspace',
    stock: 50,
    imageUrl: 'https://images.unsplash.com/photo-1615663245857-ac93bb7c39e7?w=600',
    sku: 'SKU-0064'
  }
];

async function seed() {
  try {
    await connectDB();

    await Promise.all([
      User.deleteMany({}),
      Product.deleteMany({}),
      Cart.deleteMany({}),
      Order.deleteMany({})
    ]);

    const admin = await User.create({
      name: 'Shashwat',
      email: 'admin@copper.local',
      password: 'Admin@123',
      role: 'admin'
    });

    const customers = await User.create([
      { name: 'Priya Sharma', email: 'priya@example.com', password: 'Customer@123', role: 'customer' },
      { name: 'Rahul Verma', email: 'rahul@example.com', password: 'Customer@123', role: 'customer' },
      { name: 'Ananya Singh', email: 'ananya@example.com', password: 'Customer@123', role: 'customer' },
      { name: 'Vikram Nair', email: 'vikram@example.com', password: 'Customer@123', role: 'customer' },
      { name: 'Deepika Rao', email: 'deepika@example.com', password: 'Customer@123', role: 'customer' }
    ]);

    const products = await Product.insertMany(SAMPLE_PRODUCTS);
    const byName = new Map(products.map((p) => [p.name, p]));

    const buildOrderItem = (name, quantity) => {
      const p = byName.get(name);
      return {
        product: p._id,
        name: p.name,
        price: p.price,
        quantity,
        imageUrl: p.imageUrl,
        subtotal: p.price * quantity
      };
    };

    const sampleOrders = [
      {
        customer: customers[4]._id,
        items: [buildOrderItem('Mouse Pad XL', 1)],
        totalAmount: 249,
        status: 'Delivered',
        createdAt: new Date(Date.now() - 1000 * 60 * 60 * 48)
      },
      {
        customer: customers[3]._id,
        items: [buildOrderItem('Laptop Sleeve', 1)],
        totalAmount: 599,
        status: 'Shipped',
        createdAt: new Date(Date.now() - 1000 * 60 * 60 * 36)
      },
      {
        customer: customers[2]._id,
        items: [buildOrderItem('USB-C Hub 7-in-1', 1)],
        totalAmount: 899,
        status: 'Delivered',
        createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24)
      },
      {
        customer: customers[1]._id,
        items: [buildOrderItem('Phone Stand', 1)],
        totalAmount: 349,
        status: 'Shipped',
        createdAt: new Date(Date.now() - 1000 * 60 * 60 * 12)
      },
      {
        customer: customers[0]._id,
        items: [buildOrderItem('Wireless Earbuds', 1)],
        totalAmount: 1299,
        status: 'Pending',
        createdAt: new Date(Date.now() - 1000 * 60 * 60 * 2)
      }
    ];

    await Order.insertMany(sampleOrders);

    console.log('Database seeded successfully:');
    console.log(`- Admin: ${admin.email} / Admin@123`);
    console.log(`- Customer: ${customers[0].email} / Customer@123`);
    console.log(`- Products created: ${products.length}`);
    console.log(`- Sample orders created: ${sampleOrders.length}`);
  } catch (error) {
    console.error('Seed failed:', error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seed();
