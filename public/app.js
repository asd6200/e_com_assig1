const state = {
  token: localStorage.getItem('copper_token') || null,
  user: null,
  view: 'dashboard',
  dashboard: null,
  products: [],
  orders: [],
  customers: [],
  cart: { items: [], totalItems: 0, totalAmount: 0 },
  filters: {
    search: '',
    category: '',
    minPrice: '',
    maxPrice: '',
    sort: 'newest'
  }
};

const el = (id) => document.getElementById(id);

function formatINR(amount) {
  const num = Number(amount || 0);
  return '₹' + num.toLocaleString('en-IN');
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getInitials(name = 'U') {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function getFormattedDate() {
  return new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
}

function showToast(message, type = 'info') {
  const container = el('toast-container');
  const item = document.createElement('div');
  item.className = `toast ${type}`;
  item.textContent = message;
  container.appendChild(item);
  setTimeout(() => item.remove(), 3400);
}

async function api(path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };
  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }

  const res = await fetch(path, { ...options, headers });
  const json = await res.json().catch(() => ({}));

  if (!res.ok) {
    if (res.status === 401 && state.token && !path.startsWith('/api/auth/login')) {
      logout();
    }
    throw new Error(json.message || `Request failed (${res.status})`);
  }
  return json;
}

/* Auth */
function showAuthScreen() {
  el('auth-screen').classList.remove('hidden');
  el('app-shell').classList.add('hidden');
}

function showAppShell() {
  el('auth-screen').classList.add('hidden');
  el('app-shell').classList.remove('hidden');
}

function setToken(token) {
  state.token = token;
  if (token) {
    localStorage.setItem('copper_token', token);
  } else {
    localStorage.removeItem('copper_token');
  }
}

function logout() {
  setToken(null);
  state.user = null;
  state.dashboard = null;
  state.cart = { items: [], totalItems: 0, totalAmount: 0 };
  showAuthScreen();
}

async function bootstrapSession() {
  if (!state.token) {
    showAuthScreen();
    return;
  }

  try {
    const me = await api('/api/auth/me');
    state.user = me.data.user;
    state.view = state.user.role === 'admin' ? 'dashboard' : 'storefront';
    updateChrome();
    showAppShell();
    await loadCurrentView();
  } catch {
    logout();
  }
}

function updateChrome() {
  const user = state.user;
  const initials = getInitials(user.name);
  el('topbar-avatar').textContent = user.name.slice(0, 1).toUpperCase();
  el('topbar-name').textContent = user.name;
  el('topbar-role').textContent = user.role === 'admin' ? 'Admin' : 'Customer';

  el('sidebar-avatar').textContent = initials;
  el('sidebar-name').textContent = user.name;
  el('sidebar-role-badge').textContent = user.role.toUpperCase();

  el('topbar-cart-btn').classList.toggle('hidden', user.role === 'admin' && state.view !== 'storefront' && state.view !== 'cart');

  renderSidebarNav();
}

const ADMIN_NAV_GROUPS = [
  {
    label: 'OVERVIEW',
    items: [{ id: 'dashboard', label: 'Dashboard', icon: 'grid' }]
  },
  {
    label: 'CATALOG',
    items: [
      { id: 'inventory', label: 'Inventory', icon: 'box' },
      { id: 'products', label: 'Products', icon: 'tag' }
    ]
  },
  {
    label: 'COMMERCE',
    items: [
      { id: 'orders', label: 'Orders', icon: 'bag' },
      { id: 'customers', label: 'Customers', icon: 'users' },
      { id: 'storefront', label: 'Storefront', icon: 'shop' }
    ]
  },
  {
    label: 'INTEGRATIONS',
    items: [
      { id: 'suppliers', label: 'Suppliers', icon: 'truck' },
      { id: 'apisync', label: 'API Sync', icon: 'code' }
    ]
  },
  {
    label: 'PREFERENCES',
    items: [{ id: 'settings', label: 'Settings', icon: 'settings' }]
  }
];

const CUSTOMER_NAV_GROUPS = [
  {
    label: 'SHOP',
    items: [
      { id: 'storefront', label: 'Browse Products', icon: 'shop' },
      { id: 'cart', label: 'Shopping Cart', icon: 'bag' },
      { id: 'my-orders', label: 'My Orders', icon: 'truck' }
    ]
  },
  {
    label: 'PREFERENCES',
    items: [{ id: 'settings', label: 'Account', icon: 'settings' }]
  }
];

function navIcon(name) {
  const icons = {
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    box: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
    tag: '<path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><circle cx="7" cy="7" r="1.5"/>',
    bag: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    shop: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
    truck: '<rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>',
    code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'
  };
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">${icons[name] || icons.grid}</svg>`;
}

function renderSidebarNav() {
  const groups = state.user.role === 'admin' ? ADMIN_NAV_GROUPS : CUSTOMER_NAV_GROUPS;
  const nav = el('sidebar-nav');
  nav.innerHTML = groups
    .map(
      (g) => `
      <div class="nav-group-label">${g.label}</div>
      ${g.items
        .map(
          (item) => `
          <button type="button" class="nav-item ${state.view === item.id ? 'active' : ''}" data-view="${item.id}">
            ${navIcon(item.icon)}
            <span>${item.label}</span>
          </button>`
        )
        .join('')}
    `
    )
    .join('');

  nav.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });
}

const VIEW_LABELS = {
  dashboard: 'Dashboard',
  inventory: 'Inventory',
  products: 'Products',
  orders: 'Orders',
  customers: 'Customers',
  storefront: 'Storefront',
  cart: 'Shopping Cart',
  'my-orders': 'My Orders',
  suppliers: 'Suppliers',
  apisync: 'API Sync',
  settings: 'Settings',
  help: 'Help & Docs'
};

async function switchView(view) {
  state.view = view;
  el('breadcrumb-current').textContent = VIEW_LABELS[view] || 'Dashboard';
  document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === view);
  });
  el('topbar-cart-btn').classList.toggle(
    'hidden',
    state.user.role === 'admin' && view !== 'storefront' && view !== 'cart'
  );
  await loadCurrentView();
}

async function loadCurrentView() {
  const main = el('main-content');
  main.innerHTML = '<div class="panel-card empty-state">Loading...</div>';

  try {
    if (state.view === 'dashboard' && state.user.role === 'admin') {
      const res = await api('/api/admin/dashboard');
      state.dashboard = res.data;
      el('alert-dot').classList.toggle('hidden', res.data.inventoryAlerts.length === 0);
      renderDashboard();
    } else if (state.view === 'products') {
      await fetchProducts();
      renderAdminProducts();
    } else if (state.view === 'inventory') {
      await fetchProducts();
      renderInventory();
    } else if (state.view === 'orders') {
      const res = await api('/api/orders?limit=50');
      state.orders = res.data.orders;
      renderAdminOrders();
    } else if (state.view === 'customers') {
      const res = await api('/api/admin/customers');
      state.customers = res.data.customers;
      renderCustomers();
    } else if (state.view === 'storefront') {
      await Promise.all([fetchProducts(), fetchCart()]);
      renderStorefront();
    } else if (state.view === 'cart') {
      await fetchCart();
      renderCart();
    } else if (state.view === 'my-orders') {
      const res = await api('/api/orders/my-orders');
      state.orders = res.data.orders;
      renderMyOrders();
    } else if (state.view === 'suppliers') {
      renderSuppliers();
    } else if (state.view === 'apisync') {
      const health = await api('/health');
      renderApiSync(health);
    } else if (state.view === 'settings') {
      renderSettings();
    } else if (state.view === 'help') {
      renderHelp();
    }
  } catch (err) {
    main.innerHTML = `<div class="panel-card empty-state">${escapeHtml(err.message)}</div>`;
    showToast(err.message, 'error');
  }
}

async function fetchProducts() {
  const params = new URLSearchParams();
  if (state.filters.search) params.set('search', state.filters.search);
  if (state.filters.category) params.set('category', state.filters.category);
  if (state.filters.minPrice) params.set('minPrice', state.filters.minPrice);
  if (state.filters.maxPrice) params.set('maxPrice', state.filters.maxPrice);
  if (state.filters.sort) params.set('sort', state.filters.sort);
  params.set('limit', '50');
  const res = await api(`/api/products?${params.toString()}`);
  state.products = res.data.products;
}

async function fetchCart() {
  const res = await api('/api/cart');
  state.cart = res.data.cart;
  el('cart-badge').textContent = state.cart.totalItems || 0;
}

/* Views */
function renderDashboard() {
  const { metrics, recentOrders, inventoryAlerts } = state.dashboard;

  el('main-content').innerHTML = `
    <section class="greeting-card">
      <div>
        <h2>👋 ${getGreeting()}, ${escapeHtml(state.user.name)}!</h2>
        <p class="greeting-date">${getFormattedDate()}</p>
      </div>
      <button type="button" class="btn btn-primary" id="dash-quick-add">+ Quick Add Product →</button>
    </section>

    <section class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">Total Revenue</span>
          <span class="kpi-icon">₹</span>
        </div>
        <div class="kpi-value-row">
          <span class="kpi-value">${formatINR(metrics.totalRevenue)}</span>
        </div>
        <div class="kpi-sub"><span class="trend-up">↑ Live</span> from non-cancelled orders</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">Total Orders</span>
          <span class="kpi-icon">${navIcon('bag')}</span>
        </div>
        <div class="kpi-value-row">
          <span class="kpi-value">${metrics.totalOrders.toLocaleString('en-IN')}</span>
        </div>
        <div class="kpi-sub"><span class="trend-up">↑ Active</span> MongoDB order records</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">Active Products</span>
          <span class="kpi-icon">${navIcon('box')}</span>
        </div>
        <div class="kpi-value-row">
          <span class="kpi-value">${metrics.activeProducts}</span>
        </div>
        <div class="kpi-sub"><span>${metrics.totalProducts}</span> total catalog SKUs</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">Pending Orders</span>
          <span class="kpi-icon">◷</span>
        </div>
        <div class="kpi-value-row">
          <span class="kpi-value">${metrics.pendingOrders}</span>
          <span class="new-pill">${metrics.pendingOrders} new</span>
        </div>
        <div class="kpi-sub">${metrics.pendingOrders > 0 ? 'requires attention' : 'all caught up'}</div>
      </div>
    </section>

    <section class="quick-actions-section">
      <h4 class="section-micro-title">Quick Actions</h4>
      <div class="quick-actions-row">
        <button type="button" class="pill-action primary" id="qa-add-product">+ Add Product</button>
        <button type="button" class="pill-action" data-goto="orders">Manage Orders</button>
        <button type="button" class="pill-action" data-goto="suppliers">Sync Suppliers</button>
        <button type="button" class="pill-action" data-goto="inventory">View Reports</button>
        <button type="button" class="pill-action" data-goto="customers">Customer Support</button>
      </div>
    </section>

    <section class="dashboard-grid">
      <div class="panel-card">
        <div class="panel-header">
          <h3>Recent Orders</h3>
          <button type="button" class="btn-link" data-goto="orders">View all</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Order</th>
                <th>Customer</th>
                <th>Product</th>
                <th>Amount</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              ${
                recentOrders.length === 0
                  ? '<tr><td colspan="5" class="empty-state">No orders yet.</td></tr>'
                  : recentOrders
                      .map((o) => {
                        const firstItem = o.items[0]?.name || 'Order items';
                        const extra = o.items.length > 1 ? ` +${o.items.length - 1}` : '';
                        return `
                          <tr>
                            <td class="mono">#${o._id.slice(-4).toUpperCase()}</td>
                            <td>${escapeHtml(o.customer?.name || 'Customer')}</td>
                            <td>${escapeHtml(firstItem)}${extra}</td>
                            <td><strong>${formatINR(o.totalAmount)}</strong></td>
                            <td><span class="badge badge-${o.status}">${o.status}</span></td>
                          </tr>
                        `;
                      })
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </div>

      <div class="panel-card">
        <div class="panel-header">
          <h3>Inventory Alerts</h3>
          <button type="button" class="btn-link" data-goto="inventory">Manage</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Product</th>
                <th>SKU</th>
                <th>Stock</th>
                <th>Level</th>
              </tr>
            </thead>
            <tbody>
              ${
                inventoryAlerts.length === 0
                  ? '<tr><td colspan="4" class="empty-state">All products have healthy stock levels.</td></tr>'
                  : inventoryAlerts
                      .map(
                        (item) => `
                        <tr>
                          <td><strong>${escapeHtml(item.name)}</strong></td>
                          <td class="mono">${escapeHtml(item.sku)}</td>
                          <td>${item.stock} left</td>
                          <td><span class="badge badge-${item.level}">${item.level}</span></td>
                        </tr>
                      `
                      )
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    </section>
  `;

  el('dash-quick-add').addEventListener('click', () => openProductModal());
  el('qa-add-product').addEventListener('click', () => openProductModal());
  el('main-content').querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.goto));
  });
}

function renderAdminProducts() {
  el('main-content').innerHTML = `
    <div class="view-header">
      <h2>Products Catalog</h2>
      <button type="button" class="btn btn-primary" id="new-product-btn">+ Add Product</button>
    </div>

    ${renderFilterBarHtml()}

    <div class="panel-card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>SKU</th>
              <th>Category</th>
              <th>Price</th>
              <th>Stock</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${
              state.products.length === 0
                ? '<tr><td colspan="6" class="empty-state">No matching products found.</td></tr>'
                : state.products
                    .map(
                      (p) => `
                      <tr>
                        <td>
                          <div class="flex-row">
                            <img class="thumb-sm" src="${escapeHtml(p.imageUrl)}" alt="${escapeHtml(p.name)}" />
                            <div>
                              <strong>${escapeHtml(p.name)}</strong>
                              <div class="mono">${escapeHtml(p.description.slice(0, 48))}...</div>
                            </div>
                          </div>
                        </td>
                        <td class="mono">${escapeHtml(p.sku || '—')}</td>
                        <td>${escapeHtml(p.category)}</td>
                        <td><strong>${formatINR(p.price)}</strong></td>
                        <td>
                          <span class="badge badge-${p.stock <= 5 ? 'Low' : p.stock <= 15 ? 'Medium' : 'Healthy'}">
                            ${p.stock} in stock
                          </span>
                        </td>
                        <td>
                          <div class="flex-row">
                            <button type="button" class="btn btn-secondary btn-sm edit-prod" data-id="${p._id}">Edit</button>
                            <button type="button" class="btn btn-danger btn-sm del-prod" data-id="${p._id}">Delete</button>
                          </div>
                        </td>
                      </tr>
                    `
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>
    </div>
  `;

  el('new-product-btn').addEventListener('click', () => openProductModal());
  bindFilterBarEvents();

  el('main-content').querySelectorAll('.edit-prod').forEach((btn) => {
    btn.addEventListener('click', () => {
      const prod = state.products.find((p) => p._id === btn.dataset.id);
      if (prod) openProductModal(prod);
    });
  });

  el('main-content').querySelectorAll('.del-prod').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this product?')) return;
      try {
        await api(`/api/products/${btn.dataset.id}`, { method: 'DELETE' });
        showToast('Product deleted', 'success');
        await loadCurrentView();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

function renderInventory() {
  el('main-content').innerHTML = `
    <div class="view-header">
      <h2>Inventory Management</h2>
      <button type="button" class="btn btn-primary" id="inv-add-btn">+ Add Product</button>
    </div>
    <div class="panel-card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>SKU</th>
              <th>Category</th>
              <th>Stock Level</th>
              <th>Status</th>
              <th>Quick Restock</th>
            </tr>
          </thead>
          <tbody>
            ${state.products
              .map((p) => {
                const level = p.stock <= 5 ? 'Low' : p.stock <= 15 ? 'Medium' : 'Healthy';
                return `
                  <tr>
                    <td><strong>${escapeHtml(p.name)}</strong></td>
                    <td class="mono">${escapeHtml(p.sku || `SKU-${p._id.slice(-4).toUpperCase()}`)}</td>
                    <td>${escapeHtml(p.category)}</td>
                    <td><strong>${p.stock}</strong> units</td>
                    <td><span class="badge badge-${level}">${level}</span></td>
                    <td>
                      <div class="flex-row">
                        <button type="button" class="btn btn-secondary btn-sm restock-btn" data-id="${p._id}" data-stock="${p.stock + 5}">+5</button>
                        <button type="button" class="btn btn-secondary btn-sm restock-btn" data-id="${p._id}" data-stock="${p.stock + 20}">+20</button>
                      </div>
                    </td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  el('inv-add-btn').addEventListener('click', () => openProductModal());
  el('main-content').querySelectorAll('.restock-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await api(`/api/products/${btn.dataset.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ stock: Number(btn.dataset.stock) })
        });
        showToast('Stock updated', 'success');
        await loadCurrentView();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

function renderAdminOrders() {
  const statuses = ['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];
  el('main-content').innerHTML = `
    <div class="view-header">
      <h2>Orders Management</h2>
    </div>
    <div class="panel-card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Order ID</th>
              <th>Customer</th>
              <th>Items</th>
              <th>Total</th>
              <th>Status</th>
              <th>Update Status</th>
            </tr>
          </thead>
          <tbody>
            ${
              state.orders.length === 0
                ? '<tr><td colspan="6" class="empty-state">No orders found.</td></tr>'
                : state.orders
                    .map(
                      (o) => `
                      <tr>
                        <td class="mono">#${o._id.slice(-6).toUpperCase()}</td>
                        <td>
                          <strong>${escapeHtml(o.customer?.name || 'Customer')}</strong>
                          <div class="mono">${escapeHtml(o.customer?.email || '')}</div>
                        </td>
                        <td>${o.items.map((i) => `${escapeHtml(i.name)} × ${i.quantity}`).join(', ')}</td>
                        <td><strong>${formatINR(o.totalAmount)}</strong></td>
                        <td><span class="badge badge-${o.status}">${o.status}</span></td>
                        <td>
                          <select class="control-select order-status-sel" data-id="${o._id}" ${
                        o.status === 'Cancelled' ? 'disabled' : ''
                      }>
                            ${statuses
                              .map(
                                (s) =>
                                  `<option value="${s}" ${o.status === s ? 'selected' : ''}>${s}</option>`
                              )
                              .join('')}
                          </select>
                        </td>
                      </tr>
                    `
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>
    </div>
  `;

  el('main-content').querySelectorAll('.order-status-sel').forEach((sel) => {
    sel.addEventListener('change', async () => {
      try {
        await api(`/api/orders/${sel.dataset.id}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: sel.value })
        });
        showToast(`Order status updated to ${sel.value}`, 'success');
        await loadCurrentView();
      } catch (err) {
        showToast(err.message, 'error');
        await loadCurrentView();
      }
    });
  });
}

function renderCustomers() {
  el('main-content').innerHTML = `
    <div class="view-header">
      <h2>Customers</h2>
    </div>
    <div class="panel-card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Orders</th>
              <th>Total Spent</th>
              <th>Joined</th>
            </tr>
          </thead>
          <tbody>
            ${
              state.customers.length === 0
                ? '<tr><td colspan="5" class="empty-state">No customers registered yet.</td></tr>'
                : state.customers
                    .map(
                      (c) => `
                      <tr>
                        <td><strong>${escapeHtml(c.name)}</strong></td>
                        <td>${escapeHtml(c.email)}</td>
                        <td>${c.orderCount}</td>
                        <td><strong>${formatINR(c.totalSpent)}</strong></td>
                        <td class="mono">${new Date(c.createdAt).toLocaleDateString('en-IN')}</td>
                      </tr>
                    `
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderFilterBarHtml() {
  return `
    <div class="filter-bar">
      <input id="f-search" class="control-input" type="text" placeholder="Search products..." value="${escapeHtml(state.filters.search)}" />
      <input id="f-category" class="control-input price-input" type="text" placeholder="Category" value="${escapeHtml(state.filters.category)}" />
      <input id="f-min" class="control-input price-input" type="number" min="0" placeholder="Min ₹" value="${escapeHtml(state.filters.minPrice)}" />
      <input id="f-max" class="control-input price-input" type="number" min="0" placeholder="Max ₹" value="${escapeHtml(state.filters.maxPrice)}" />
      <select id="f-sort" class="control-select">
        <option value="newest" ${state.filters.sort === 'newest' ? 'selected' : ''}>Newest</option>
        <option value="price_asc" ${state.filters.sort === 'price_asc' ? 'selected' : ''}>Price: Low → High</option>
        <option value="price_desc" ${state.filters.sort === 'price_desc' ? 'selected' : ''}>Price: High → Low</option>
      </select>
      <button type="button" id="f-apply" class="btn btn-primary btn-sm">Apply</button>
      <button type="button" id="f-reset" class="btn btn-secondary btn-sm">Reset</button>
    </div>
  `;
}

function bindFilterBarEvents() {
  el('f-apply').addEventListener('click', async () => {
    state.filters.search = el('f-search').value.trim();
    state.filters.category = el('f-category').value.trim();
    state.filters.minPrice = el('f-min').value.trim();
    state.filters.maxPrice = el('f-max').value.trim();
    state.filters.sort = el('f-sort').value;
    await loadCurrentView();
  });

  el('f-reset').addEventListener('click', async () => {
    state.filters = { search: '', category: '', minPrice: '', maxPrice: '', sort: 'newest' };
    await loadCurrentView();
  });
}

function renderStorefront() {
  el('main-content').innerHTML = `
    <div class="view-header">
      <h2>Storefront Catalog</h2>
      <button type="button" class="btn btn-primary" id="view-cart-btn">
        View Cart (${state.cart.totalItems || 0}) — ${formatINR(state.cart.totalAmount || 0)}
      </button>
    </div>

    ${renderFilterBarHtml()}

    <div class="product-grid">
      ${
        state.products.length === 0
          ? '<div class="panel-card empty-state">No products match your filters.</div>'
          : state.products
              .map(
                (p) => `
                <article class="product-card">
                  <img class="product-img" src="${escapeHtml(p.imageUrl)}" alt="${escapeHtml(p.name)}" />
                  <div class="product-body">
                    <div class="product-meta">
                      <span>${escapeHtml(p.category)}</span>
                      <span>${p.stock > 0 ? `${p.stock} left` : 'Out of stock'}</span>
                    </div>
                    <h3 class="product-title">${escapeHtml(p.name)}</h3>
                    <p class="product-desc">${escapeHtml(p.description)}</p>
                    <div class="product-footer">
                      <span class="product-price">${formatINR(p.price)}</span>
                      <button
                        type="button"
                        class="btn btn-primary btn-sm add-cart-btn"
                        data-id="${p._id}"
                        ${p.stock < 1 ? 'disabled' : ''}
                      >
                        ${p.stock < 1 ? 'Sold Out' : '+ Add to Cart'}
                      </button>
                    </div>
                  </div>
                </article>
              `
              )
              .join('')
      }
    </div>
  `;

  el('view-cart-btn').addEventListener('click', () => switchView('cart'));
  bindFilterBarEvents();

  el('main-content').querySelectorAll('.add-cart-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const res = await api('/api/cart', {
          method: 'POST',
          body: JSON.stringify({ productId: btn.dataset.id, quantity: 1 })
        });
        state.cart = res.data.cart;
        el('cart-badge').textContent = state.cart.totalItems;
        el('view-cart-btn').textContent = `View Cart (${state.cart.totalItems}) — ${formatINR(state.cart.totalAmount)}`;
        showToast('Added to cart', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

function renderCart() {
  const items = state.cart.items || [];
  el('main-content').innerHTML = `
    <div class="view-header">
      <h2>Shopping Cart</h2>
      <button type="button" class="btn btn-secondary" id="back-to-shop">← Continue Shopping</button>
    </div>
    <div class="cart-layout">
      <div class="panel-card">
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Product</th>
                <th>Unit Price</th>
                <th>Quantity</th>
                <th>Subtotal</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${
                items.length === 0
                  ? '<tr><td colspan="5" class="empty-state">Your cart is empty.</td></tr>'
                  : items
                      .map(
                        (item) => `
                        <tr>
                          <td><strong>${escapeHtml(item.product.name)}</strong></td>
                          <td>${formatINR(item.unitPrice)}</td>
                          <td>
                            <div class="flex-row">
                              <button type="button" class="btn btn-secondary btn-sm qty-btn" data-id="${item.product._id}" data-qty="${item.quantity - 1}">-</button>
                              <strong>${item.quantity}</strong>
                              <button type="button" class="btn btn-secondary btn-sm qty-btn" data-id="${item.product._id}" data-qty="${item.quantity + 1}">+</button>
                            </div>
                          </td>
                          <td><strong>${formatINR(item.subtotal)}</strong></td>
                          <td>
                            <button type="button" class="btn btn-danger btn-sm rm-cart-btn" data-id="${item.product._id}">Remove</button>
                          </td>
                        </tr>
                      `
                      )
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </div>

      <div class="panel-card summary-card">
        <h3 style="margin-top:0">Order Summary</h3>
        <div class="summary-row"><span>Items</span><span>${state.cart.totalItems || 0}</span></div>
        <div class="summary-row summary-total"><span>Total</span><span>${formatINR(state.cart.totalAmount || 0)}</span></div>
        <button type="button" id="place-order-btn" class="btn btn-primary btn-block" ${items.length === 0 ? 'disabled' : ''}>
          Place Order
        </button>
      </div>
    </div>
  `;

  el('back-to-shop').addEventListener('click', () => switchView('storefront'));

  el('main-content').querySelectorAll('.qty-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const res = await api(`/api/cart/${btn.dataset.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ quantity: Number(btn.dataset.qty) })
        });
        state.cart = res.data.cart;
        el('cart-badge').textContent = state.cart.totalItems || 0;
        renderCart();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  el('main-content').querySelectorAll('.rm-cart-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const res = await api(`/api/cart/${btn.dataset.id}`, { method: 'DELETE' });
        state.cart = res.data.cart;
        el('cart-badge').textContent = state.cart.totalItems || 0;
        renderCart();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  el('place-order-btn').addEventListener('click', async () => {
    try {
      await api('/api/orders', { method: 'POST', body: JSON.stringify({}) });
      showToast('Order placed successfully!', 'success');
      await fetchCart();
      await switchView(state.user.role === 'admin' ? 'orders' : 'my-orders');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

function renderMyOrders() {
  el('main-content').innerHTML = `
    <div class="view-header">
      <h2>My Orders</h2>
      <button type="button" class="btn btn-primary" id="shop-again-btn">Browse Products</button>
    </div>
    <div class="panel-card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Order ID</th>
              <th>Items</th>
              <th>Total</th>
              <th>Status</th>
              <th>Placed On</th>
            </tr>
          </thead>
          <tbody>
            ${
              state.orders.length === 0
                ? '<tr><td colspan="5" class="empty-state">You have not placed any orders yet.</td></tr>'
                : state.orders
                    .map(
                      (o) => `
                      <tr>
                        <td class="mono">#${o._id.slice(-6).toUpperCase()}</td>
                        <td>${o.items.map((i) => `${escapeHtml(i.name)} × ${i.quantity}`).join(', ')}</td>
                        <td><strong>${formatINR(o.totalAmount)}</strong></td>
                        <td><span class="badge badge-${o.status}">${o.status}</span></td>
                        <td class="mono">${new Date(o.createdAt).toLocaleString('en-IN')}</td>
                      </tr>
                    `
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>
    </div>
  `;

  el('shop-again-btn').addEventListener('click', () => switchView('storefront'));
}

function renderSuppliers() {
  el('main-content').innerHTML = `
    <div class="view-header"><h2>Suppliers</h2></div>
    <div class="panel-card" style="padding:20px">
      <p>Connected catalog suppliers are synced with your live MongoDB inventory.</p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Supplier</th><th>Category</th><th>Lead Time</th><th>Status</th></tr></thead>
          <tbody>
            <tr><td><strong>Apex Acoustics Pvt Ltd</strong></td><td>Audio</td><td>2-3 days</td><td><span class="badge badge-Delivered">Synced</span></td></tr>
            <tr><td><strong>Vertex Peripherals</strong></td><td>Accessories &amp; Cables</td><td>1-2 days</td><td><span class="badge badge-Delivered">Synced</span></td></tr>
            <tr><td><strong>DeskCraft Studio</strong></td><td>Workspace &amp; Bags</td><td>3-5 days</td><td><span class="badge badge-Shipped">Active</span></td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderApiSync(health) {
  el('main-content').innerHTML = `
    <div class="view-header"><h2>API Sync &amp; Health</h2></div>
    <div class="panel-card" style="padding:20px">
      <p>Backend API status: <span class="badge badge-Shipped">${escapeHtml(health.status)}</span> (${escapeHtml(health.timestamp)})</p>
      <p class="mono">Base endpoints: /api/auth • /api/products • /api/cart • /api/orders • /api/admin</p>
    </div>
  `;
}

function renderSettings() {
  el('main-content').innerHTML = `
    <div class="view-header"><h2>Settings</h2></div>
    <div class="panel-card" style="padding:20px">
      <p><strong>Signed in as:</strong> ${escapeHtml(state.user.name)} (${escapeHtml(state.user.email)})</p>
      <p><strong>Role:</strong> <span class="role-pill">${escapeHtml(state.user.role)}</span></p>
      <p><strong>Database:</strong> MongoDB connected via <code>MONGODB_URI</code></p>
    </div>
  `;
}

function renderHelp() {
  el('main-content').innerHTML = `
    <div class="view-header"><h2>Help &amp; Docs</h2></div>
    <div class="panel-card" style="padding:20px">
      <h3 style="margin-top:0">Copper API Quick Reference</h3>
      <ul>
        <li><code>POST /api/auth/register</code> &amp; <code>POST /api/auth/login</code> — JWT authentication with bcrypt</li>
        <li><code>GET /api/products</code> &amp; <code>POST /api/products</code> — Search, category &amp; price filtering, admin CRUD</li>
        <li><code>GET /api/cart</code> &amp; <code>POST /api/cart</code> — Server-calculated shopping cart totals</li>
        <li><code>POST /api/orders</code> &amp; <code>PATCH /api/orders/:id/status</code> — Atomic stock deduction &amp; order tracking</li>
      </ul>
    </div>
  `;
}

/* Product Modal */
function openProductModal(product = null) {
  el('product-modal-title').textContent = product ? 'Edit Product' : 'Add New Product';
  el('prod-id').value = product ? product._id : '';
  el('prod-name').value = product ? product.name : '';
  el('prod-sku').value = product ? product.sku || '' : '';
  el('prod-category').value = product ? product.category : '';
  el('prod-price').value = product ? product.price : '';
  el('prod-stock').value = product ? product.stock : '';
  el('prod-image').value = product
    ? product.imageUrl
    : 'https://images.unsplash.com/photo-1590658268037-6bf12165a8df?w=600';
  el('prod-description').value = product ? product.description : '';
  el('product-modal').classList.remove('hidden');
}

function closeProductModal() {
  el('product-modal').classList.add('hidden');
}

/* Event Bindings */
document.addEventListener('DOMContentLoaded', () => {
  el('tab-login').addEventListener('click', () => {
    el('tab-login').classList.add('active');
    el('tab-register').classList.remove('active');
    el('login-form').classList.remove('hidden');
    el('register-form').classList.add('hidden');
    el('auth-error').classList.add('hidden');
  });

  el('tab-register').addEventListener('click', () => {
    el('tab-register').classList.add('active');
    el('tab-login').classList.remove('active');
    el('register-form').classList.remove('hidden');
    el('login-form').classList.add('hidden');
    el('auth-error').classList.add('hidden');
  });

  el('fill-admin').addEventListener('click', () => {
    el('login-email').value = 'admin@copper.local';
    el('login-password').value = 'Admin@123';
  });

  el('fill-customer').addEventListener('click', () => {
    el('login-email').value = 'priya@example.com';
    el('login-password').value = 'Customer@123';
  });

  el('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    el('auth-error').classList.add('hidden');
    try {
      const res = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: el('login-email').value.trim(),
          password: el('login-password').value
        })
      });
      setToken(res.data.token);
      await bootstrapSession();
    } catch (err) {
      el('auth-error').textContent = err.message;
      el('auth-error').classList.remove('hidden');
    }
  });

  el('register-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    el('auth-error').classList.add('hidden');
    try {
      const res = await api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: el('reg-name').value.trim(),
          email: el('reg-email').value.trim(),
          password: el('reg-password').value
        })
      });
      setToken(res.data.token);
      await bootstrapSession();
    } catch (err) {
      el('auth-error').textContent = err.message;
      el('auth-error').classList.remove('hidden');
    }
  });

  el('logout-btn').addEventListener('click', logout);
  el('brand-home').addEventListener('click', (e) => {
    e.preventDefault();
    switchView(state.user?.role === 'admin' ? 'dashboard' : 'storefront');
  });
  el('topbar-search-btn').addEventListener('click', () =>
    switchView(state.user?.role === 'admin' ? 'products' : 'storefront')
  );
  el('topbar-alerts-btn').addEventListener('click', () =>
    switchView(state.user?.role === 'admin' ? 'inventory' : 'my-orders')
  );
  el('topbar-cart-btn').addEventListener('click', () => switchView('cart'));

  document.querySelector('.sidebar-footer [data-view="help"]').addEventListener('click', () => {
    switchView('help');
  });

  el('close-product-modal').addEventListener('click', closeProductModal);
  el('cancel-product-modal').addEventListener('click', closeProductModal);

  el('product-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = el('prod-id').value;
    const payload = {
      name: el('prod-name').value.trim(),
      sku: el('prod-sku').value.trim() || undefined,
      category: el('prod-category').value.trim(),
      price: Number(el('prod-price').value),
      stock: Number(el('prod-stock').value),
      imageUrl: el('prod-image').value.trim(),
      description: el('prod-description').value.trim()
    };

    try {
      if (id) {
        await api(`/api/products/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        showToast('Product updated', 'success');
      } else {
        await api('/api/products', { method: 'POST', body: JSON.stringify(payload) });
        showToast('Product added', 'success');
      }
      closeProductModal();
      await loadCurrentView();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  bootstrapSession();
});
