const productGrid = document.getElementById('product-grid');
const cart = new Map();
const currency = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
let products = [];
let currentCategory = 'Todos';
let searchTerm = '';
let customer = null;
let pendingCheckout = false;
let pendingReview = false;
let toastTimer;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function safeImage(product) {
  const image = typeof product.image === 'string' ? product.image : '';
  if (/^\/images\/[A-Za-z0-9._/-]+$/.test(image) && !image.split('/').includes('..')) return image;
  try {
    if (new URL(image).protocol === 'https:') return image;
  } catch {
    return '/images/prenda.svg';
  }
  return '/images/prenda.svg';
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'No se pudo completar la solicitud.');
  return data;
}

function showToast(message, isError = false) {
  const toast = document.getElementById('toast');
  toast.textContent = message instanceof Error ? message.message : message;
  toast.classList.toggle('error', isError || message instanceof Error);
  toast.classList.remove('hidden');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.add('hidden'), 3600);
}

function renderCategories() {
  const categories = ['Todos', ...new Set(products.map((product) => product.category).filter(Boolean))];
  if (!categories.includes(currentCategory)) currentCategory = 'Todos';
  document.getElementById('category-filters').innerHTML = categories.map((category) => `
    <button class="filter-button ${category === currentCategory ? 'active' : ''}" data-category="${escapeHtml(category)}">${escapeHtml(category)}</button>
  `).join('');
}

function renderProducts() {
  const term = searchTerm.toLocaleLowerCase('es-MX');
  const filtered = products.filter((product) => {
    const categoryMatches = currentCategory === 'Todos' || product.category === currentCategory;
    const searchMatches = !term || `${product.name || ''} ${product.category || ''} ${product.description || ''}`
      .toLocaleLowerCase('es-MX').includes(term);
    return categoryMatches && searchMatches;
  });
  productGrid.innerHTML = filtered.map((product) => {
    const id = String(product.id);
    const stock = Number(product.stock);
    const price = Number(product.price);
    const available = Number.isFinite(stock) && stock > 0;
    return `<article class="product-card">
      <div class="product-image-wrap"><img class="product-image" src="${escapeHtml(safeImage(product))}" alt="${escapeHtml(product.name || 'Prenda Luna')}" loading="lazy">
        <span class="product-category-tag">${escapeHtml(product.category || 'Colección Luna')}</span>
        ${available ? `<button class="quick-add" data-add-product="${escapeHtml(id)}" aria-label="Añadir ${escapeHtml(product.name || 'prenda')} a la bolsa">+</button>` : '<span class="sold-out">AGOTADO</span>'}
      </div>
      <div class="product-info"><span class="product-category">${escapeHtml(product.category || 'Colección')}</span><h3>${escapeHtml(product.name || 'Prenda')}</h3>
        <div class="product-bottom"><span class="product-price">${Number.isFinite(price) ? currency.format(price) : 'Precio no disponible'}${product.unit ? `<small> · ${escapeHtml(product.unit)}</small>` : ''}</span><span class="product-stock">${available ? `${stock} disponibles` : 'Sin inventario'}</span></div>
      </div>
    </article>`;
  }).join('');
  const empty = products.length === 0;
  document.getElementById('empty-catalog').classList.toggle('hidden', !empty && filtered.length !== 0);
  if (!empty && !filtered.length) {
    productGrid.innerHTML = '<div class="empty-state"><h3>No encontramos esa prenda</h3><p>Prueba con otro nombre o categoría.</p></div>';
  }
  productGrid.classList.toggle('hidden', empty);
  productGrid.querySelectorAll('img').forEach((image) => {
    image.addEventListener('error', () => {
      if (image.dataset.fallbackApplied) return;
      image.dataset.fallbackApplied = 'true';
      image.src = '/images/prenda.svg';
    }, { once: true });
  });
}

function renderReviewProducts() {
  const select = document.getElementById('review-product');
  const currentId = select.value;
  select.innerHTML = products.map((product) => `
    <option value="${escapeHtml(String(product.id))}">${escapeHtml(product.name || 'Prenda')}</option>
  `).join('');
  if (products.some((product) => String(product.id) === currentId)) select.value = currentId;
  document.getElementById('review-submit').disabled = products.length === 0;
}

function formatReviewDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium' }).format(date);
}

async function loadReviews() {
  const list = document.getElementById('review-list');
  try {
    const { reviews, summary } = await api('/api/store/reviews');
    list.classList.remove('reviews-empty');
    const count = Number(summary.count) || 0;
    const average = Number(summary.average) || 0;
    document.getElementById('review-summary').innerHTML = `
      <strong>${count ? average.toFixed(1) : '—'}</strong>
      <span class="review-summary-stars" aria-label="${count ? `${average.toFixed(1)} de 5 estrellas` : 'Sin calificaciones'}">${count ? '★'.repeat(Math.round(average)) : '☆☆☆☆☆'}</span>
      <span>${count} ${count === 1 ? 'reseña' : 'reseñas'}</span>
    `;
    list.innerHTML = reviews.length ? reviews.map((review) => {
      const rating = Number(review.rating);
      return `<article class="review-card">
        <div class="review-card-header">
          <strong>${escapeHtml(review.customerName || 'Cliente')}</strong>
          <span class="review-date">${escapeHtml(formatReviewDate(review.createdAt))}</span>
        </div>
        <p class="review-product-name">${escapeHtml(review.productName || 'Prenda')}</p>
        <span class="review-stars" aria-label="${rating} de 5 estrellas">${'★'.repeat(rating)}${'☆'.repeat(5 - rating)}</span>
        <p class="review-comment">${escapeHtml(review.comment)}</p>
      </article>`;
    }).join('') : '<p class="reviews-empty">Todavía no hay reseñas. Cuando pruebes una prenda, comparte aquí tu experiencia.</p>';
  } catch (error) {
    list.textContent = `No se pudieron cargar las reseñas: ${error.message}`;
    list.classList.add('reviews-empty');
  }
}

function persistCart() {
  try {
    localStorage.setItem('luna-cart', JSON.stringify([...cart.entries()]));
  } catch {
    showToast('No se pudo guardar la bolsa en este navegador.', true);
  }
}

function loadCart() {
  try {
    const saved = JSON.parse(localStorage.getItem('luna-cart') || '[]');
    if (Array.isArray(saved)) {
      for (const [id, quantity] of saved) {
        const product = products.find((item) => String(item.id) === String(id));
        if (product && Number.isInteger(quantity) && quantity > 0 && quantity <= Number(product.stock)) {
          cart.set(String(id), quantity);
        }
      }
    }
  } catch {
    localStorage.removeItem('luna-cart');
  }
  renderCart();
}

function renderCart() {
  const entries = [...cart.entries()].map(([id, quantity]) => ({
    product: products.find((item) => String(item.id) === id), quantity
  })).filter((entry) => entry.product);
  const count = entries.reduce((sum, entry) => sum + entry.quantity, 0);
  document.getElementById('cart-count').textContent = String(count);
  document.getElementById('cart-items').innerHTML = entries.map(({ product, quantity }) => `
    <article class="cart-line">
      <img src="${escapeHtml(safeImage(product))}" alt="">
      <div><h3>${escapeHtml(product.name)}</h3><p>${currency.format(Number(product.price))}${product.unit ? ` · ${escapeHtml(product.unit)}` : ''}</p>
        <div class="quantity-controls"><button data-cart-change="${escapeHtml(String(product.id))}" data-delta="-1" aria-label="Quitar una unidad">−</button><span>${quantity}</span><button data-cart-change="${escapeHtml(String(product.id))}" data-delta="1" aria-label="Añadir una unidad" ${quantity >= Number(product.stock) ? 'disabled' : ''}>+</button></div>
      </div><strong>${currency.format(Number(product.price) * quantity)}</strong>
    </article>
  `).join('');
  document.getElementById('cart-empty').classList.toggle('hidden', entries.length > 0);
  document.getElementById('cart-summary').classList.toggle('hidden', entries.length === 0);
  document.getElementById('cart-subtotal').textContent = currency.format(entries.reduce((sum, entry) => sum + Number(entry.product.price) * entry.quantity, 0));
}

function openCart() {
  document.getElementById('drawer-scrim').classList.remove('hidden');
  document.getElementById('cart-drawer').classList.add('open');
  document.getElementById('cart-drawer').setAttribute('aria-hidden', 'false');
}

function closeCart() {
  document.getElementById('drawer-scrim').classList.add('hidden');
  document.getElementById('cart-drawer').classList.remove('open');
  document.getElementById('cart-drawer').setAttribute('aria-hidden', 'true');
}

function openAuth(mode = 'login') {
  document.getElementById('auth-scrim').classList.remove('hidden');
  setAuthMode(mode);
}

function closeAuth() {
  document.getElementById('auth-scrim').classList.add('hidden');
}

function setAuthMode(mode) {
  document.getElementById('customer-login').classList.toggle('hidden', mode !== 'login');
  document.getElementById('customer-register').classList.toggle('hidden', mode !== 'register');
  document.querySelectorAll('.auth-tab').forEach((tab) => tab.classList.toggle('active', tab.dataset.authMode === mode));
  document.getElementById('auth-title').innerHTML = mode === 'login' ? 'Hola, de nuevo<span>.</span>' : 'Empecemos algo<span>.</span>';
}

function updateCustomer(user) {
  customer = user;
  document.getElementById('account-label').textContent = user ? user.name.split(' ')[0] : 'Mi cuenta';
  document.getElementById('review-auth-hint').textContent = user
    ? `Publicas como ${user.name.split(' ')[0]}. Puedes actualizar tu reseña de cada prenda.`
    : 'Inicia sesión o crea una cuenta para publicar.';
}

async function loadStore() {
  try {
    const { products: items } = await api('/api/store/products');
    products = items;
    const demoProducts = products.some((product) => Number(product.demo) === 1);
    const notice = document.getElementById('store-notice');
    notice.textContent = demoProducts
      ? 'Catálogo de muestra: los precios y productos son ilustrativos; personaliza el inventario antes de vender.'
      : '';
    notice.classList.toggle('hidden', !demoProducts);
    renderCategories();
    renderProducts();
    renderReviewProducts();
    loadCart();
    await loadReviews();
  } catch (error) {
    document.getElementById('store-notice').textContent = error.message;
    document.getElementById('store-notice').classList.remove('hidden');
    document.getElementById('empty-catalog').classList.remove('hidden');
  }
}

document.getElementById('category-filters').addEventListener('click', (event) => {
  const button = event.target.closest('[data-category]');
  if (!button) return;
  currentCategory = button.dataset.category;
  renderCategories();
  renderProducts();
});
document.getElementById('product-search').addEventListener('input', (event) => {
  searchTerm = event.target.value.trim();
  renderProducts();
});
productGrid.addEventListener('click', (event) => {
  const button = event.target.closest('[data-add-product]');
  if (!button) return;
  const product = products.find((item) => String(item.id) === button.dataset.addProduct);
  if (!product) return;
  const quantity = cart.get(String(product.id)) || 0;
  if (quantity >= Number(product.stock)) return showToast('No hay más unidades disponibles.', true);
  cart.set(String(product.id), quantity + 1);
  persistCart();
  renderCart();
  showToast(`${product.name} se añadió a tu bolsa.`);
});
document.getElementById('cart-items').addEventListener('click', (event) => {
  const button = event.target.closest('[data-cart-change]');
  if (!button) return;
  const id = button.dataset.cartChange;
  const quantity = (cart.get(id) || 0) + Number(button.dataset.delta);
  const product = products.find((item) => String(item.id) === id);
  if (quantity < 1) cart.delete(id);
  else if (product && quantity <= Number(product.stock)) cart.set(id, quantity);
  persistCart();
  renderCart();
});
document.getElementById('cart-open').addEventListener('click', openCart);
document.getElementById('drawer-scrim').addEventListener('click', closeCart);
document.querySelector('[data-close-drawer]').addEventListener('click', closeCart);
document.getElementById('continue-shopping').addEventListener('click', closeCart);
document.getElementById('account-open').addEventListener('click', () => customer
  ? (window.confirm(`¿Cerrar la sesión de ${customer.name}?`)
    ? api('/api/store/logout', { method: 'POST' }).then(() => {
      updateCustomer(null);
      showToast('Cerraste tu sesión.');
    }).catch((error) => showToast(error, true))
    : undefined)
  : openAuth('login'));
document.querySelectorAll('[data-close-auth]').forEach((button) => button.addEventListener('click', () => {
  pendingReview = false;
  closeAuth();
}));
document.getElementById('auth-scrim').addEventListener('click', (event) => {
  if (event.target.id === 'auth-scrim') {
    pendingReview = false;
    closeAuth();
  }
});
document.querySelectorAll('[data-auth-mode]').forEach((button) => button.addEventListener('click', () => setAuthMode(button.dataset.authMode)));

document.getElementById('customer-login').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const message = document.getElementById('login-error');
  message.textContent = '';
  try {
    const { user } = await api('/api/store/login', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form))) });
    updateCustomer(user);
    form.reset();
    closeAuth();
    showToast(`Qué gusto verte, ${user.name.split(' ')[0]}.`);
    if (pendingCheckout) await checkout();
    if (pendingReview) await submitReview();
  } catch (error) {
    message.textContent = error.message;
  }
});

document.getElementById('customer-register').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const message = document.getElementById('register-error');
  message.textContent = '';
  try {
    const { user } = await api('/api/store/register', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form))) });
    updateCustomer(user);
    form.reset();
    closeAuth();
    showToast(`Tu cuenta está lista, ${user.name.split(' ')[0]}.`);
    if (pendingCheckout) await checkout();
    if (pendingReview) await submitReview();
  } catch (error) {
    message.textContent = error.message;
  }
});

async function submitReview() {
  if (!customer) {
    pendingReview = true;
    openAuth('login');
    return;
  }

  pendingReview = false;
  const form = document.getElementById('review-form');
  const button = document.getElementById('review-submit');
  const errorMessage = document.getElementById('review-error');
  const values = Object.fromEntries(new FormData(form));
  errorMessage.textContent = '';
  button.disabled = true;
  try {
    await api('/api/store/reviews', {
      method: 'POST',
      body: JSON.stringify({
        productId: Number(values.productId),
        rating: Number(values.rating),
        comment: values.comment
      })
    });
    form.reset();
    await loadReviews();
    showToast('Tu reseña se publicó correctamente.');
  } catch (error) {
    if (error.message.includes('Inicia sesión')) {
      updateCustomer(null);
      pendingReview = true;
      openAuth('login');
    } else {
      errorMessage.textContent = error.message;
    }
  } finally {
    button.disabled = products.length === 0;
  }
}

async function checkout() {
  if (!cart.size) return;
  if (!customer) {
    pendingCheckout = true;
    closeCart();
    openAuth('login');
    return;
  }
  const button = document.getElementById('checkout-button');
  button.disabled = true;
  try {
    const { order } = await api('/api/store/orders', {
      method: 'POST',
      body: JSON.stringify({ items: [...cart.entries()].map(([productId, quantity]) => ({ productId, quantity })) })
    });
    cart.clear();
    persistCart();
    await loadStore();
    closeCart();
    showToast(`${order.demo ? 'Pedido de muestra' : 'Pedido'} #${order.id} registrado. Total: ${currency.format(order.total)}.`);
  } catch (error) {
    if (error.message.includes('Inicia sesión')) {
      updateCustomer(null);
      closeCart();
      openAuth('login');
    } else {
      showToast(error, true);
    }
  } finally {
    pendingCheckout = false;
    button.disabled = false;
  }
}

document.getElementById('review-form').addEventListener('submit', (event) => {
  event.preventDefault();
  submitReview();
});
document.getElementById('checkout-button').addEventListener('click', checkout);
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    closeCart();
    closeAuth();
  }
});

api('/api/store/me').then(({ user }) => updateCustomer(user)).catch(() => updateCustomer(null));
loadStore();
