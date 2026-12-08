// =================================================================
// Cards tab — 30th Celebration checklist
// Shows every card in the set; ones we haven't found are dimmed.
// Data lives in cards-data.js (CARD_SET_CARDS, FOUND_CARD_IDS).
// =================================================================

const cardsState = {
  initialized: false,
  rarities: new Set(),   // empty = all rarities
  show: 'all',           // 'all' | 'found' | 'missing'
  search: '',
  visible: [],           // cards currently shown, for modal prev/next
  modalIndex: -1,
  view: localStorage.getItem('cardsView') === 'binder' ? 'binder' : 'grid',
  page: 0,               // binder: first page shown (0-based)
};

const BINDER_SLOTS = 9;  // 3×3 pockets per page, like the real binder
const wideBinder = window.matchMedia('(min-width: 900px)');   // two-page spread

const foundCardIds = new Set(FOUND_CARD_IDS);
const rarityByMatch = Object.fromEntries(CARD_RARITIES.map(r => [r.match, r]));

const GROUP_LABELS = {
  main: '30th Celebration',
  classic: 'Classic Collection',
  promo: 'Black Star Promo',
  energy: 'Basic Energy',
};

function escapeCardText(s) {
  return String(s ?? '').replace(/[&<>"']/g, ch => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

function isCardFound(card) {
  return foundCardIds.has(card.id);
}

// Classic reprints show the number printed on the card (e.g. 149/147),
// since that's what you read off the card; promos/energy use their code.
function cardNumberLabel(card) {
  if (card.group === 'promo' || card.group === 'energy') return card.number;
  if (card.printed) return card.printed;                 // e.g. 149/147, B/RGB
  if (card.group === 'classic') return `CLC ${card.number}`;
  return `#${card.number}`;
}

// -----------------------------------------------------------------
// Rendering
// -----------------------------------------------------------------

function renderCardsProgress() {
  const total = CARD_SET_CARDS.length;
  const found = CARD_SET_CARDS.filter(isCardFound).length;
  const pct = total ? Math.round((found / total) * 100) : 0;
  document.getElementById('cards-progress-count').textContent = `${found} / ${total}`;
  document.getElementById('cards-progress-pct').textContent = `${pct}%`;
  document.getElementById('cards-progress-fill').style.width = `${pct}%`;
}

function renderRarityFilters() {
  const list = document.getElementById('cards-rarity-list');
  list.innerHTML = CARD_RARITIES.map(r => {
    const inRarity = CARD_SET_CARDS.filter(c => c.rarity === r.match);
    const found = inRarity.filter(isCardFound).length;
    return `
      <label class="rarity-chip" style="--rarity-color:${r.color}">
        <input type="checkbox" value="${r.key}">
        <span class="rarity-chip-body">
          <span class="rarity-chip-symbol" aria-hidden="true">${r.symbol}</span>
          <span class="rarity-chip-label">${r.label}</span>
          <span class="rarity-chip-count">${found}/${inRarity.length}</span>
        </span>
      </label>`;
  }).join('');

  list.querySelectorAll('input').forEach(input => {
    input.addEventListener('change', () => {
      if (input.checked) cardsState.rarities.add(input.value);
      else cardsState.rarities.delete(input.value);
      renderCardGrid();
    });
  });
}

function getVisibleCards() {
  const q = cardsState.search.trim().toLowerCase();
  const allowed = new Set(
    CARD_RARITIES.filter(r => cardsState.rarities.has(r.key)).map(r => r.match)
  );
  return CARD_SET_CARDS.filter(card => {
    if (allowed.size && !allowed.has(card.rarity)) return false;
    if (cardsState.show === 'found' && !isCardFound(card)) return false;
    if (cardsState.show === 'missing' && isCardFound(card)) return false;
    if (q && ![card.name, card.number, card.printed || ''].some(v => v.toLowerCase().includes(q))) return false;
    return true;
  });
}

function tcgplayerImageUrl(card, size) {
  if (!card.tcgplayer) return null;
  const dims = size === 'high' ? '1000x1000' : '400x400';
  return `https://tcgplayer-cdn.tcgplayer.com/product/${card.tcgplayer}_in_${dims}.jpg`;
}

// TCGdex scan first, TCGplayer product image otherwise
function cardImageUrl(card, size) {
  if (card.image) return `${card.image}/${size}.webp`;
  return tcgplayerImageUrl(card, size);
}

// If the first image fails, try the TCGplayer one; if that fails too,
// show the drawn stand-in
function cardImageFailed(img) {
  const backup = img.dataset.backup;
  if (backup) {
    delete img.dataset.backup;
    img.src = backup;
  } else {
    img.parentNode.classList.add('tcg-art--failed');
  }
}

function cardPlaceholderHtml(card) {
  const color = CARD_TYPE_COLORS[card.type] || '#5a6b8c';
  const rarity = rarityByMatch[card.rarity];
  return `
    <div class="tcg-art-placeholder" style="--type-color:${color}">
      <span class="tcg-ph-group">${GROUP_LABELS[card.group]}</span>
      <span class="tcg-ph-name">${escapeCardText(card.name)}</span>
      <span class="tcg-ph-type">${escapeCardText(card.type || '')}</span>
      <span class="tcg-ph-symbol" style="color:${rarity ? rarity.color : '#fff'}">${rarity ? rarity.symbol : ''}</span>
      <span class="tcg-ph-number">${escapeCardText(cardNumberLabel(card))}</span>
    </div>`;
}

// Card scan, falling back to a drawn stand-in if there's no image
// or it fails to load. Sideways cards (BREAK, LEGEND halves) are
// detected on load and turned upright to fill the portrait frame.
function cardArtHtml(card, size) {
  const url = cardImageUrl(card, size);
  if (!url) return cardPlaceholderHtml(card);
  const backup = card.image ? tcgplayerImageUrl(card, size) : null;
  return `
    <div class="tcg-art">
      <img class="tcg-art-img" src="${url}" alt="${escapeCardText(card.name)} card" loading="lazy" decoding="async"
           onload="if (this.naturalWidth > this.naturalHeight) this.parentNode.classList.add('tcg-art--landscape')"
           ${backup ? `data-backup="${backup}"` : ''} onerror="cardImageFailed(this)">
      ${cardPlaceholderHtml(card)}
    </div>`;
}

// Number of active filters, shown on the collapsed Filters button
function updateFilterBadge() {
  const count = cardsState.rarities.size + (cardsState.show !== 'all' ? 1 : 0);
  const badge = document.getElementById('cards-filter-badge');
  badge.textContent = count;
  badge.hidden = count === 0;
}

function renderCardGrid({ keepPage = false } = {}) {
  updateFilterBadge();
  const grid = document.getElementById('cards-grid');
  const cards = getVisibleCards();
  cardsState.visible = cards;
  document.getElementById('cards-results-count').textContent = cards.length;

  const binder = cardsState.view === 'binder';
  grid.hidden = binder;
  document.getElementById('cards-binder').hidden = !binder;
  if (binder) {
    if (!keepPage) cardsState.page = 0;
    renderBinder();
    return;
  }

  if (!cards.length) {
    grid.innerHTML = '<p class="cards-empty">No cards match these filters.</p>';
    return;
  }

  grid.innerHTML = cards.map((card, i) => {
    const found = isCardFound(card);
    const rarity = rarityByMatch[card.rarity];
    return `
      <button class="tcg-tile ${found ? 'tcg-tile--found' : 'tcg-tile--missing'}" data-index="${i}" role="listitem"
              aria-label="${escapeCardText(card.name)} ${escapeCardText(cardNumberLabel(card))}, ${rarity ? rarity.label : ''}${found ? ', found' : ', not found yet'}">
        <div class="tcg-tile-art">
          ${cardArtHtml(card, 'low')}
        </div>
        <div class="tcg-tile-info">
          <span class="tcg-tile-number">${escapeCardText(cardNumberLabel(card))}</span>
          <span class="tcg-tile-name">${escapeCardText(card.name)}</span>
          <span class="tcg-tile-rarity" style="color:${rarity ? rarity.color : 'inherit'}">
            <span aria-hidden="true">${rarity ? rarity.symbol : ''}</span> ${rarity ? rarity.label : ''}
          </span>
        </div>
      </button>`;
  }).join('');
}

// -----------------------------------------------------------------
// Binder mode — 3×3 pages, flipped like the real binder
// -----------------------------------------------------------------

function binderPagesPerSpread() {
  return wideBinder.matches ? 2 : 1;
}

// Pocket layout matching our binder: cards in order, and each section
// (main set, Classic Collection, Energy, promos) starts on a fresh page,
// leaving the rest of the previous page's pockets empty.
// Returns indexes into cardsState.visible, with null for empty pockets.
function binderLayout() {
  const slots = [];
  const padToPage = () => { while (slots.length % BINDER_SLOTS) slots.push(null); };
  let prevGroup = null;
  cardsState.visible.forEach((card, i) => {
    if (prevGroup !== null && card.group !== prevGroup) padToPage();
    slots.push(i);
    prevGroup = card.group;
  });
  return slots;
}

function binderTotalPages() {
  return Math.max(1, Math.ceil(binderLayout().length / BINDER_SLOTS));
}

// Binder page holding a card (by index into cardsState.visible)
function binderPageOf(index) {
  return Math.floor(binderLayout().indexOf(index) / BINDER_SLOTS);
}

function binderSlotHtml(index) {
  const card = index === null ? null : cardsState.visible[index];
  if (!card) return '<div class="binder-slot binder-slot--empty" aria-hidden="true"></div>';
  const found = isCardFound(card);
  return `
    <button class="binder-slot ${found ? '' : 'binder-slot--missing'}" data-index="${index}"
            aria-label="${escapeCardText(card.name)} ${escapeCardText(cardNumberLabel(card))}${found ? ', found' : ', not found yet'}">
      ${cardArtHtml(card, 'low')}
    </button>`;
}

function renderBinder() {
  const per = binderPagesPerSpread();
  const layout = binderLayout();
  const total = Math.max(1, Math.ceil(layout.length / BINDER_SLOTS));
  // Keep the first page of a spread on an even page so spreads stay paired
  let page = Math.min(Math.max(cardsState.page, 0), total - 1);
  page -= page % per;
  cardsState.page = page;

  const spread = document.getElementById('binder-spread');
  spread.classList.toggle('binder-spread--two', per === 2);
  let html = '';
  for (let p = page; p < page + per; p++) {
    const side = per === 2 ? (p === page ? 'binder-page--left' : 'binder-page--right') : '';
    if (p >= total) { html += `<div class="binder-page binder-page--blank ${side}"></div>`; continue; }
    let slots = '';
    for (let i = 0; i < BINDER_SLOTS; i++) slots += binderSlotHtml(layout[p * BINDER_SLOTS + i] ?? null);
    html += `<div class="binder-page ${side}" aria-label="Page ${p + 1}">${slots}</div>`;
  }
  spread.innerHTML = cardsState.visible.length
    ? html : '<p class="cards-empty">No cards match these filters.</p>';

  const last = Math.min(page + per, total);
  document.getElementById('binder-page-label').textContent =
    per === 2 && last > page + 1 ? `Pages ${page + 1}–${last} of ${total}` : `Page ${page + 1} of ${total}`;
  document.getElementById('binder-prev').disabled = page === 0;
  document.getElementById('binder-next').disabled = page + per >= total;
}

function setCardsView(view) {
  cardsState.view = view;
  localStorage.setItem('cardsView', view);
  document.querySelectorAll('.cards-view-btn').forEach(b => {
    const active = b.dataset.view === view;
    b.classList.toggle('cards-view-btn--active', active);
    b.setAttribute('aria-pressed', String(active));
  });
  renderCardGrid();
}

// -----------------------------------------------------------------
// Card detail modal
// -----------------------------------------------------------------

function openCardDetail(index) {
  const card = cardsState.visible[index];
  if (!card) return;
  cardsState.modalIndex = index;
  const rarity = rarityByMatch[card.rarity];
  const found = isCardFound(card);

  document.getElementById('cards-modal-body').innerHTML = `
    <div class="cards-modal-art ${found ? '' : 'cards-modal-art--missing'}">${cardArtHtml(card, 'high')}</div>
    <div class="cards-modal-details">
      <h2 id="cards-modal-title">${escapeCardText(card.name)}</h2>
      <dl>
        <dt>Number</dt><dd>${escapeCardText(card.group === 'classic' ? `CLC ${card.number}` : card.group === 'main' ? `#${card.number}` : card.number)}</dd>
        ${card.printed ? `<dt>Printed</dt><dd>${escapeCardText(card.printed)}</dd>` : ''}
        <dt>Set</dt><dd>${GROUP_LABELS[card.group]}</dd>
        <dt>Rarity</dt><dd style="color:${rarity ? rarity.color : 'inherit'}">${rarity ? `${rarity.symbol} ${rarity.label}` : '—'}</dd>
        ${card.type ? `<dt>Type</dt><dd>${escapeCardText(card.type)}</dd>` : ''}
        ${card.illustrator ? `<dt>Artist</dt><dd>${escapeCardText(card.illustrator)}</dd>` : ''}
      </dl>
      <p class="cards-modal-status ${found ? 'is-found' : ''}">${found ? '✓ In our collection' : 'Still looking for this one'}</p>
    </div>`;

  const modal = document.getElementById('cards-modal');
  const wasHidden = modal.hidden;
  modal.hidden = false;
  document.body.style.overflow = 'hidden';
  if (wasHidden) document.getElementById('cards-modal-close').focus({ preventScroll: true });
}

function closeCardDetail() {
  document.getElementById('cards-modal').hidden = true;
  document.body.style.overflow = '';
  const index = cardsState.modalIndex;
  cardsState.modalIndex = -1;
  // Binder: if you swiped to a card on another page, land on that page
  if (cardsState.view === 'binder' && index >= 0) {
    cardsState.page = binderPageOf(index);
    renderBinder();
  }
  const el = document.querySelector(`#cards-section [data-index="${index}"]`);
  if (el) el.focus({ preventScroll: true });
}

function stepCardDetail(delta) {
  const n = cardsState.visible.length;
  if (!n || cardsState.modalIndex < 0) return;
  openCardDetail((cardsState.modalIndex + delta + n) % n);
}

// -----------------------------------------------------------------
// Init
// -----------------------------------------------------------------

function initCardsPage() {
  if (cardsState.initialized) return;
  cardsState.initialized = true;

  renderCardsProgress();
  renderRarityFilters();
  setCardsView(cardsState.view);

  // Binder: view toggle, page turns (swipe, arrows, keys), taps open a card
  document.querySelectorAll('.cards-view-btn').forEach(btn => {
    btn.addEventListener('click', () => setCardsView(btn.dataset.view));
  });
  const binderSpread = document.getElementById('binder-spread');
  const binderPager = attachPageTurn(binderSpread, {
    canMove: dir => {
      const next = cardsState.page + dir * binderPagesPerSpread();
      return next >= 0 && next < binderTotalPages();
    },
    onMove: dir => {
      cardsState.page += dir * binderPagesPerSpread();
      renderBinder();
    },
  });
  document.getElementById('binder-prev').addEventListener('click', () => binderPager.flip(-1));
  document.getElementById('binder-next').addEventListener('click', () => binderPager.flip(1));
  binderSpread.addEventListener('click', e => {
    const slot = e.target.closest('.binder-slot[data-index]');
    if (slot) openCardDetail(Number(slot.dataset.index));
  });
  document.addEventListener('keydown', e => {
    if (cardsState.view !== 'binder' || document.getElementById('cards-section').hidden) return;
    if (!document.getElementById('cards-modal').hidden) return;
    if (e.target.closest('input, textarea, select')) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); binderPager.flip(-1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); binderPager.flip(1); }
  });
  wideBinder.addEventListener('change', () => {
    if (cardsState.view === 'binder') renderBinder();
  });

  const filterToggle = document.getElementById('cards-filter-toggle');
  const filterPanel  = document.getElementById('cards-filter-panel');
  filterToggle.addEventListener('click', () => {
    const open = filterPanel.hidden;
    filterPanel.hidden = !open;
    filterToggle.setAttribute('aria-expanded', String(open));
  });

  document.getElementById('cards-search').addEventListener('input', e => {
    cardsState.search = e.target.value;
    renderCardGrid();
  });

  document.querySelectorAll('.cards-show-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      cardsState.show = btn.dataset.show;
      document.querySelectorAll('.cards-show-btn').forEach(b => {
        const active = b === btn;
        b.classList.toggle('cards-show-btn--active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      renderCardGrid();
    });
  });

  document.getElementById('cards-reset').addEventListener('click', () => {
    cardsState.rarities.clear();
    cardsState.search = '';
    document.getElementById('cards-search').value = '';
    document.querySelectorAll('#cards-rarity-list input').forEach(i => { i.checked = false; });
    document.querySelector('.cards-show-btn[data-show="all"]').click();
  });

  document.getElementById('cards-grid').addEventListener('click', e => {
    const tile = e.target.closest('.tcg-tile');
    if (tile) openCardDetail(Number(tile.dataset.index));
  });

  document.getElementById('cards-modal-close').addEventListener('click', closeCardDetail);
  document.getElementById('cards-modal-backdrop').addEventListener('click', closeCardDetail);
  // Swipe the card like a book page; arrows and keys use the same turn
  const pager = attachPageTurn(document.getElementById('cards-modal-body'), {
    canMove: () => cardsState.visible.length > 1 && cardsState.modalIndex >= 0,
    onMove: dir => stepCardDetail(dir),
  });
  document.getElementById('cards-modal-prev').addEventListener('click', () => pager.flip(-1));
  document.getElementById('cards-modal-next').addEventListener('click', () => pager.flip(1));
  document.addEventListener('keydown', e => {
    if (document.getElementById('cards-modal').hidden) return;
    if (e.key === 'Escape') closeCardDetail();
    else if (e.key === 'ArrowLeft') pager.flip(-1);
    else if (e.key === 'ArrowRight') pager.flip(1);
  });
}
