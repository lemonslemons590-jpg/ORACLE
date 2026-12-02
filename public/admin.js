const loginScreen = document.getElementById('login-screen');
const appShell = document.getElementById('app-shell');
const currency = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const pageNames = {
  overview: ['Resumen', 'VISTA GENERAL', 'Esto es lo que ocurre en tu tienda hoy.'],
  products: ['Productos', 'TU COLECCIÓN', 'Edita precios e imágenes y administra la disponibilidad.'],
  orders: ['Pedidos', 'GESTIÓN DE VENTAS', 'Consulta las ventas de tu tienda.'],
  users: ['Clientes', 'COMUNIDAD LUNA', 'Consulta las cuentas y administra su acceso.'],
  admins: ['Administradores', 'GESTIÓN DEL EQUIPO', 'Controla quién tiene acceso al panel.']
};
let toastTimer;
let currentAdmin;
let productRecords = [];

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function dateValue(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

async function request(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && url !== '/api/login') showLogin();
    throw new Error(data.error || 'No se pudo completar la solicitud.');
  }
  return data;
}

function showLogin() {
  appShell.classList.add('hidden');
  loginScreen.classList.remove('hidden');
  currentAdmin = null;
}

function showToast(message, isError = false) {
  const toast = document.getElementById('toast');
  toast.textContent = message instanceof Error ? message.message : message;
  toast.classList.toggle('error', isError || message instanceof Error);
  toast.classList.remove('hidden');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.add('hidden'), 4200);
}

function showEmpty(id, empty) {
  document.getElementById(id).classList.toggle('hidden', !empty);
}

function setCount(id, count) {
  document.getElementById(id).textContent = Number(count || 0).toLocaleString('es-MX');
}

function orderId(order) {
  return `#${String(order.id || '').padStart(6, '0')}`;
}

function orderStatus(order) {
  const raw = String(order.status || 'Pendiente');
  const normalized = raw.toLowerCase();
  const className = /delivered|complete|completed|entregado|completado|pagado/.test(normalized)
    ? 'success'
    : /cancel|blocked|cancelado/.test(normalized) ? 'danger'
      : /pending|processing|pendiente|procesando|enviado/.test(normalized) ? 'warning' : '';
  return `<span class="status-pill ${className}">${escapeHtml(raw)}</span>${Number(order.demo) ? '<span class="demo-label">MUESTRA</span>' : ''}`;
}

function renderOrders(orders, bodyId, emptyId) {
  document.getElementById(bodyId).innerHTML = orders.map((order) => {
    const itemsCell = bodyId === 'orders-body' ? `<td>${escapeHtml(order.items || '—')}</td>` : '';
    return `<tr><td><strong>${escapeHtml(orderId(order))}</strong></td>
      <td><strong>${escapeHtml(order.customerName || 'Cliente')}</strong><span class="cell-secondary">${escapeHtml(order.email || '')}</span></td>
      ${itemsCell}<td>${escapeHtml(dateValue(order.createdAt))}</td><td>${orderStatus(order)}</td>
      <td><strong>${escapeHtml(currency.format(Number(order.total) || 0))}</strong></td></tr>`;
  }).join('');
  showEmpty(emptyId, orders.length === 0);
}

async function loadOverview() {
  const { counts, recentOrders } = await request('/api/dashboard');
  setCount('stat-users', counts.users);
  setCount('stat-orders', counts.orders);
  setCount('stat-products', counts.products);
  setCount('stat-admins', counts.admins);
  setCount('user-nav-count', counts.users);
  renderOrders(recentOrders, 'recent-orders-body', 'recent-orders-empty');
}

async function loadUsers() {
  const { users } = await request('/api/users');
  document.getElementById('users-count').textContent = `${users.length} cuentas`;
  document.getElementById('users-body').innerHTML = users.map((user) => {
    const active = Number(user.active) === 1;
    return `<tr><td><strong>${escapeHtml(user.name || 'Cliente')}</strong></td>
      <td>${escapeHtml(user.email || '—')}</td><td>${escapeHtml(dateValue(user.createdAt))}</td>
      <td><span class="status-pill ${active ? 'success' : 'danger'}">${active ? 'Activa' : 'Bloqueada'}</span></td>
      <td><button class="row-action" data-toggle-user="${escapeHtml(user.id)}" data-active="${active ? 0 : 1}">${active ? 'Bloquear' : 'Desbloquear'}</button></td></tr>`;
  }).join('');
  showEmpty('users-empty', users.length === 0);
}

async function loadOrders() {
  const { orders } = await request('/api/orders');
  document.getElementById('orders-count').textContent = `${orders.length} pedidos`;
  renderOrders(orders, 'orders-body', 'orders-empty');
}

async function loadProducts() {
  const { products } = await request('/api/products');
  productRecords = products;
  document.getElementById('products-body').innerHTML = products.map((product) => {
    const active = Number(product.active) === 1;
    return `<tr>
    <td><strong>${escapeHtml(product.name || 'Prenda')}</strong>${product.description ? `<span class="cell-secondary">${escapeHtml(product.description)}</span>` : ''}</td>
    <td>${escapeHtml(product.category || '—')}${Number(product.demo) ? '<span class="demo-label">MUESTRA</span>' : ''}</td>
    <td><strong>${escapeHtml(currency.format(Number(product.price) || 0))}</strong></td>
    <td>${escapeHtml(product.stock ?? 0)}</td>
    <td><span class="status-pill ${active ? 'success' : 'danger'}">${active ? 'Disponible' : 'Oculto'}</span></td>
    <td class="product-actions">
      <button class="row-action" data-edit-product="${escapeHtml(product.id)}">Editar</button>
      <button class="row-action ${active ? 'danger-action' : ''}" data-toggle-product="${escapeHtml(product.id)}" data-active="${active ? 0 : 1}">${active ? 'Eliminar' : 'Reactivar'}</button>
    </td></tr>`;
  }).join('');
  showEmpty('products-empty', products.length === 0);
}

async function loadAdmins() {
  const { admins } = await request('/api/admins');
  document.getElementById('admins-body').innerHTML = admins.map((admin) => `<tr>
    <td><strong>${escapeHtml(admin.name || 'Administradora')}</strong></td><td>${escapeHtml(admin.email || '—')}</td>
    <td><span class="status-pill ${Number(admin.active) ? 'success' : 'danger'}">${Number(admin.active) ? 'Activa' : 'Inactiva'}</span></td>
    <td>${escapeHtml(dateValue(admin.createdAt))}</td></tr>`).join('');
  showEmpty('admins-empty', admins.length === 0);
}

async function loadAll() {
  const results = await Promise.allSettled([loadOverview(), loadProducts(), loadOrders(), loadUsers(), loadAdmins()]);
  const failure = results.find((result) => result.status === 'rejected');
  if (failure) showToast(failure.reason, true);
}

function showApp(admin) {
  currentAdmin = admin;
  loginScreen.classList.add('hidden');
  appShell.classList.remove('hidden');
  document.getElementById('profile-name').textContent = admin.name || 'Administradora';
  document.getElementById('profile-email').textContent = admin.email || '';
  document.getElementById('profile-avatar').textContent = (admin.name || 'L').trim().charAt(0).toUpperCase();
  loadAll();
}

function navigate(view) {
  if (!pageNames[view]) return;
  document.querySelectorAll('.nav-link').forEach((button) => button.classList.toggle('active', button.dataset.view === view));
  document.querySelectorAll('.view-panel').forEach((panel) => panel.classList.toggle('active', panel.id === `view-${view}`));
  const [title, eyebrow, subtitle] = pageNames[view];
  document.getElementById('page-title').textContent = title;
  document.querySelector('.page-heading .eyebrow').textContent = `LUNA ESTUDIO · ${eyebrow}`;
  document.getElementById('page-subtitle').textContent = subtitle;
  document.getElementById('breadcrumb-current').textContent = title;
}

function openModal(id) {
  document.getElementById(id).classList.remove('hidden');
}

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

document.getElementById('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const message = document.getElementById('login-message');
  message.textContent = '';
  try {
    const { admin } = await request('/api/login', {
      method: 'POST',
      body: JSON.stringify(Object.fromEntries(new FormData(form)))
    });
    form.reset();
    showApp(admin);
  } catch (error) {
    message.textContent = error.message;
  }
});

document.querySelector('.navigation').addEventListener('click', (event) => {
  const button = event.target.closest('[data-view]');
  if (button) navigate(button.dataset.view);
});
document.querySelectorAll('[data-go]').forEach((button) => button.addEventListener('click', () => navigate(button.dataset.go)));
document.getElementById('refresh-button').addEventListener('click', () => loadAll().catch((error) => showToast(error, true)));
document.getElementById('logout-button').addEventListener('click', async () => {
  try {
    await request('/api/logout', { method: 'POST' });
    showLogin();
  } catch (error) {
    showToast(error, true);
  }
});
document.getElementById('open-product-form').addEventListener('click', () => openModal('product-modal'));
document.getElementById('open-admin-form').addEventListener('click', () => openModal('admin-modal'));
document.getElementById('products-body').addEventListener('click', async (event) => {
  const editButton = event.target.closest('[data-edit-product]');
  if (editButton) {
    const product = productRecords.find((item) => String(item.id) === editButton.dataset.editProduct);
    if (!product) return;
    const form = document.getElementById('product-edit-form');
    form.dataset.productId = product.id;
    form.elements.price.value = product.price;
    form.elements.image.value = product.image || '/images/prenda.svg';
    document.getElementById('product-edit-title').textContent = 'Actualizar prenda';
    document.getElementById('product-edit-name').textContent = product.name;
    document.getElementById('product-edit-message').textContent = '';
    openModal('product-edit-modal');
    return;
  }

  const toggleButton = event.target.closest('[data-toggle-product]');
  if (!toggleButton) return;
  const product = productRecords.find((item) => String(item.id) === toggleButton.dataset.toggleProduct);
  if (!product) return;
  const active = Number(toggleButton.dataset.active);
  if (active === 0 && !window.confirm(`¿Eliminar "${product.name}" del catálogo? Se conservará su historial de pedidos y reseñas.`)) return;

  toggleButton.disabled = true;
  try {
    if (active === 0) {
      await request(`/api/products/${encodeURIComponent(product.id)}`, { method: 'DELETE' });
      showToast('El producto se retiró del catálogo; su historial se conservó.');
    } else {
      await request(`/api/products/${encodeURIComponent(product.id)}/active`, {
        method: 'PATCH',
        body: JSON.stringify({ active: 1 })
      });
      showToast('El producto volvió a estar disponible.');
    }
    await Promise.all([loadProducts(), loadOverview()]);
  } catch (error) {
    showToast(error, true);
  } finally {
    toggleButton.disabled = false;
  }
});
document.querySelectorAll('.close-modal').forEach((button) => button.addEventListener('click', () => {
  const modal = button.closest('.modal-backdrop');
  closeModal(modal.id);
}));
document.querySelectorAll('.modal-backdrop').forEach((backdrop) => backdrop.addEventListener('click', (event) => {
  if (event.target === backdrop) closeModal(backdrop.id);
}));

document.getElementById('product-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const message = document.getElementById('product-message');
  message.textContent = '';
  const values = Object.fromEntries(new FormData(form));
  values.price = Number(values.price);
  values.stock = Number(values.stock);
  try {
    await request('/api/products', { method: 'POST', body: JSON.stringify(values) });
    form.reset();
    closeModal('product-modal');
    await Promise.all([loadProducts(), loadOverview()]);
    showToast('La prenda se añadió a tu colección.');
  } catch (error) {
    message.textContent = error.message;
  }
});

document.getElementById('product-edit-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const message = document.getElementById('product-edit-message');
  const values = Object.fromEntries(new FormData(form));
  values.price = Number(values.price);
  message.textContent = '';
  const submitButton = form.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  try {
    await request(`/api/products/${encodeURIComponent(form.dataset.productId)}`, {
      method: 'PATCH',
      body: JSON.stringify(values)
    });
    closeModal('product-edit-modal');
    await Promise.all([loadProducts(), loadOverview()]);
    showToast('Los cambios del producto se guardaron.');
  } catch (error) {
    message.textContent = error.message;
  } finally {
    submitButton.disabled = false;
  }
});

document.getElementById('admin-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const message = document.getElementById('admin-message');
  message.textContent = '';
  try {
    await request('/api/admins', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form))) });
    form.reset();
    closeModal('admin-modal');
    await Promise.all([loadAdmins(), loadOverview()]);
    showToast('La administradora ya tiene acceso al panel.');
  } catch (error) {
    message.textContent = error.message;
  }
});

document.getElementById('users-body').addEventListener('click', async (event) => {
  const button = event.target.closest('[data-toggle-user]');
  if (!button) return;
  button.disabled = true;
  try {
    await request(`/api/users/${encodeURIComponent(button.dataset.toggleUser)}/active`, {
      method: 'PATCH',
      body: JSON.stringify({ active: Number(button.dataset.active) })
    });
    await Promise.all([loadUsers(), loadOverview()]);
    showToast(Number(button.dataset.active) ? 'Se reactivó la cuenta del cliente.' : 'Se bloqueó la cuenta del cliente.');
  } catch (error) {
    showToast(error, true);
  } finally {
    button.disabled = false;
  }
});

document.getElementById('today-label').textContent = new Intl.DateTimeFormat('es-MX', {
  weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
}).format(new Date());

request('/api/health').then(() => {
  document.getElementById('connection-note').textContent = 'Oracle Cloud conectado.';
  document.getElementById('sidebar-dot').classList.add('connected');
  document.getElementById('sidebar-db-status').textContent = 'Oracle Cloud conectado';
}).catch((error) => {
  document.getElementById('connection-note').textContent = error.message;
  document.getElementById('sidebar-dot').classList.remove('connected');
  document.getElementById('sidebar-db-status').textContent = 'Oracle sin conexión';
});

request('/api/me').then(({ admin }) => {
  if (admin) showApp(admin);
  else showLogin();
}).catch(() => showLogin());
