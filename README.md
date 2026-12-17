# E-Commerce Backend API

A RESTful e-commerce backend built with **Node.js**, **Express**, **MongoDB (Mongoose)**, **bcryptjs**, and **JWT**.

## Features

- **Authentication & Role-Based Access Control (RBAC)**
  - Secure user registration and login with `bcryptjs` password hashing and JWT bearer tokens
  - `customer` and `admin` roles
- **Product Management**
  - Stores `name`, `description`, `price`, `category`, `stock`, `imageUrl`, and optional `sku`
  - Admin-only creation, editing, and deletion of products
  - Public/customer product listing with search (`?search=`), category filter (`?category=`), price range filter (`?minPrice=&maxPrice=`), sorting (`?sort=price_asc|price_desc|newest|oldest|name_asc`), and pagination (`?page=&limit=`)
- **Shopping Cart**
  - Add products, update item quantities, remove individual items, or clear the cart
  - Validates requested quantities against live product stock
  - Calculates line-item subtotals, `totalItems`, and `totalAmount` on the server
- **Order Management**
  - Places an order from the customer's cart
  - Verifies stock availability and atomically decrements product inventory
  - Saves order items, quantities, server-computed `totalAmount`, `customer` ID, and `status` (`Pending`, `Processing`, `Shipped`, `Delivered`, `Cancelled`)
  - Customers can view their own orders; admins can list all orders and update order status (cancelling an order restores product stock)

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Configure environment variables in `.env` (already preconfigured for local MongoDB):
   ```env
   PORT=5000
   MONGODB_URI=mongodb://localhost:27017/
   MONGODB_DB_NAME=ecommerce_api
   JWT_SECRET=super-secret-jwt-key-change-in-production
   JWT_EXPIRES_IN=7d
   ```

3. (Optional) Seed sample users and products:
   ```bash
   npm run seed
   ```
   Seeded accounts:
   - **Admin**: `admin@copper.local` / `Admin@123`
   - **Customer**: `priya@example.com` / `Customer@123`

4. Start the server:
   ```bash
   npm start
   ```

5. Run automated tests:
   ```bash
   npm test
   ```

## API Endpoints

### Health
| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Health check |

### Authentication (`/api/auth`)
| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | Register a new customer |
| `POST` | `/api/auth/login` | Public | Authenticate user and return JWT |
| `GET` | `/api/auth/me` | Authenticated | Get current user profile |
| `PATCH` | `/api/auth/users/:id/role` | Admin | Update a user's role (`customer` / `admin`) |

### Products (`/api/products`)
| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/products` | Public | List, search, and filter products |
| `GET` | `/api/products/:id` | Public | Get product details |
| `POST` | `/api/products` | Admin | Create a product |
| `PUT` / `PATCH` | `/api/products/:id` | Admin | Update a product |
| `DELETE` | `/api/products/:id` | Admin | Delete a product |

**Query parameters for `GET /api/products`:**
- `search` (or `q`): case-insensitive match on name, description, or category
- `category`: case-insensitive exact category match
- `minPrice` / `maxPrice`: numeric price bounds
- `inStock`: `true` to return only items with `stock > 0`
- `sort`: `newest` (default), `oldest`, `price_asc`, `price_desc`, `name_asc`
- `page` / `limit`: pagination (defaults: `page=1`, `limit=20`)

### Shopping Cart (`/api/cart`)
| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/cart` | Authenticated | View cart with server-calculated totals |
| `POST` | `/api/cart` | Authenticated | Add item to cart (`{ productId, quantity }`) |
| `PATCH` | `/api/cart` | Authenticated | Update quantity (`{ productId, quantity }`) |
| `PATCH` / `PUT` | `/api/cart/:productId` | Authenticated | Change product quantity (`{ quantity }`, `0` removes item) |
| `DELETE` | `/api/cart/:productId` | Authenticated | Remove an item from the cart |
| `DELETE` | `/api/cart` | Authenticated | Clear the cart |

### Orders (`/api/orders`)
| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/orders` | Authenticated | Place an order from the current cart |
| `GET` | `/api/orders/my-orders` | Authenticated | View logged-in customer's orders |
| `GET` | `/api/orders` | Admin | List all orders (supports `?status=`) |
| `GET` | `/api/orders/:id` | Owner / Admin | View single order details |
| `PATCH` | `/api/orders/:id/status` | Admin | Update order status (`Pending`, `Processing`, `Shipped`, `Delivered`, `Cancelled`) |

### Admin Dashboard (`/api/admin`) & Web UI
| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/` | Public | Copper Admin Dashboard & Storefront UI |
| `GET` | `/api/admin/dashboard` | Admin | Revenue, order counts, active products, recent orders, and inventory alerts |
| `GET` | `/api/admin/customers` | Admin | Customer directory with order count and total spend |

## MongoDB Atlas Setup
1. Sign in with `atlas auth login` (or in [MongoDB Atlas](https://cloud.mongodb.com)).
2. Create an M0 cluster, a database user, and an IP access rule.
3. Update `.env` with your Atlas SRV connection string:
   ```env
   MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority
   MONGODB_DB_NAME=ecommerce_api
   ```
4. Seed initial data and start the server:
   ```bash
   npm run seed
   npm start
   ```

## Deployment

### Render (`render.yaml`)
1. Open https://render.com/deploy?repo=https://github.com/asd6200/e_com_assig1
2. Set `MONGODB_URI` to your Atlas SRV URI (`mongodb+srv://<username>:<password>@cluster0.ihve5ma.mongodb.net/?retryWrites=true&w=majority`).
3. Render uses `render.yaml` (`npm install`, `npm start`, health check `/health`).

### Vercel (`vercel.json` + `api/index.js`)
1. Import `https://github.com/asd6200/e_com_assig1` in Vercel (or run `npx vercel --prod`).
2. Add environment variables: `MONGODB_URI`, `MONGODB_DB_NAME=ecommerce_api`, `JWT_SECRET`, `JWT_EXPIRES_IN=7d`.
3. `public/` is served directly and `/api/*` + `/health` route through `api/index.js`.
