(() => {
  'use strict';

  const STATE = {
    productsData: { updatedAt: '', categories: [] },
    projectsData: { updatedAt: '', projects: [] },
    queuedFiles: new Map(), // repoPath -> { repoPath, contentBase64, dataUrl }
    localServerAvailable: false,
    dirty: false,
    editingProduct: null, // { catSlug, index } | null
    editingProjectIndex: null // number | null
  };

  const GH_STORAGE_KEY = 'tabbco_cms_github_cfg_v1';

  const esc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const slugify = (str) =>
    String(str || '')
      .toLowerCase()
      .replace(/&/g, 'and')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

  const showToast = (msg) => {
    const el = document.getElementById('cms-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-visible');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.remove('is-visible'), 4200);
  };

  const resolveProductImgUrl = (folder, imgVal) => {
    if (!imgVal) return '../assets/images/tabbco-01.png';
    if (/^(https?:|data:|\/)/i.test(imgVal)) return imgVal;
    const repoRel = imgVal.startsWith('assets/') ? imgVal : `assets/images/products/${folder}/${imgVal}`;
    const q = STATE.queuedFiles.get(repoRel);
    return q ? q.dataUrl : `../${repoRel}`;
  };

  const resolveProjectImgUrl = (imgVal) => {
    if (!imgVal) return '../assets/images/division-contracting.jpg';
    if (/^(https?:|data:|\/)/i.test(imgVal)) return imgVal;
    const repoRel = imgVal.startsWith('assets/') ? imgVal : `assets/images/projects/${imgVal}`;
    const q = STATE.queuedFiles.get(repoRel);
    return q ? q.dataUrl : `../${repoRel}`;
  };

  const markDirty = (changed = true) => {
    STATE.dirty = changed;
    const summary = document.getElementById('cms-dirty-summary');
    const qList = document.getElementById('cms-queued-assets');
    if (summary) {
      summary.textContent = changed
        ? `Unsaved changes pending (${STATE.queuedFiles.size} queued image file${STATE.queuedFiles.size === 1 ? '' : 's'}). Click Publish Changes to save.`
        : 'All changes synced with repository JSON.';
    }
    if (qList) {
      qList.innerHTML = [...STATE.queuedFiles.keys()]
        .map((p) => `<li><code>${esc(p)}</code></li>`)
        .join('');
    }
  };

  const getGithubConfig = () => {
    try {
      const raw = localStorage.getItem(GH_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore storage errors
    }
    return { owner: 'mr-desi9n', repo: 'tbbco-eg', branch: 'main', token: '' };
  };

  const saveGithubConfig = (cfg) => {
    localStorage.setItem(GH_STORAGE_KEY, JSON.stringify(cfg));
  };

  const updateEnvironmentBadge = () => {
    const badge = document.getElementById('cms-mode-badge');
    const primaryBtn = document.getElementById('btn-publish-primary');
    const gh = getGithubConfig();
    if (STATE.localServerAvailable) {
      badge.textContent = 'Local Server Mode (1-Click Save to PC Disk)';
      primaryBtn.textContent = gh.token ? 'Save Local & GitHub' : 'Save Locally';
    } else if (gh.token) {
      badge.textContent = `GitHub Connected (${gh.owner}/${gh.repo}@${gh.branch})`;
      primaryBtn.textContent = 'Publish to GitHub';
    } else {
      badge.textContent = 'Browser Mode (Save to PC Folder / GitHub Token)';
      primaryBtn.textContent = 'Publish to GitHub';
    }
  };

  // Native Dialog Helpers (including light-dismiss fallback for <=Safari)
  const setupDialogs = () => {
    document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dlg = document.getElementById(btn.dataset.closeDialog);
        dlg?.close();
      });
    });

    document.querySelectorAll('dialog').forEach((dlg) => {
      dlg.addEventListener('close', () => {
        dlg.returnValue = '';
      });
    });

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e, dlg) => {
        const r = dlg.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      for (const dlg of document.querySelectorAll('dialog[closedby="any"]')) {
        let pressedOutside = false;
        dlg.addEventListener('pointerdown', (e) => {
          pressedOutside = outside(e, dlg);
        });
        dlg.addEventListener('pointerup', (e) => {
          if (pressedOutside && outside(e, dlg)) dlg.close();
        });
      }
    }
  };

  const confirmDelete = (message) =>
    new Promise((resolve) => {
      const dlg = document.getElementById('confirm-dialog');
      const msgEl = document.getElementById('confirm-dialog-message');
      if (!dlg || !msgEl) return resolve(false);
      msgEl.textContent = message;
      const onClose = () => {
        const res = dlg.returnValue === 'confirm';
        dlg.returnValue = '';
        dlg.removeEventListener('close', onClose);
        resolve(res);
      };
      dlg.addEventListener('close', onClose);
      dlg.showModal();
    });

  // Load Initial Data
  const loadData = async () => {
    const [prodRes, projRes] = await Promise.all([
      fetch('../data/products.json', { cache: 'no-store' }),
      fetch('../data/projects.json', { cache: 'no-store' })
    ]);
    if (prodRes.ok) STATE.productsData = await prodRes.json();
    if (projRes.ok) STATE.projectsData = await projRes.json();

    try {
      const health = await fetch('/api/health', { cache: 'no-store' });
      STATE.localServerAvailable = health.ok;
    } catch {
      STATE.localServerAvailable = false;
    }
    updateEnvironmentBadge();
    populateCategorySelects();
    renderProductsTable();
    renderProjectsTable();
  };

  const populateCategorySelects = () => {
    const filterSel = document.getElementById('filter-product-cat');
    const modalSel = document.getElementById('prod-cat');
    if (filterSel) {
      const cur = filterSel.value || 'all';
      filterSel.innerHTML =
        `<option value="all">All Categories</option>` +
        STATE.productsData.categories
          .map((c) => `<option value="${esc(c.slug)}">${esc(c.title)} (${c.items.length})</option>`)
          .join('');
      filterSel.value = cur;
    }
    if (modalSel) {
      modalSel.innerHTML = STATE.productsData.categories
        .map((c) => `<option value="${esc(c.slug)}">${esc(c.title)}</option>`)
        .join('');
    }
  };

  const renderProductsTable = () => {
    const tbody = document.getElementById('tbody-products');
    const countBadge = document.getElementById('nav-count-products');
    const filterCat = document.getElementById('filter-product-cat')?.value || 'all';
    const q = (document.getElementById('filter-product-search')?.value || '').trim().toLowerCase();

    const total = STATE.productsData.categories.reduce((s, c) => s + c.items.length, 0);
    if (countBadge) countBadge.textContent = String(total);

    const rows = [];
    for (const cat of STATE.productsData.categories) {
      if (filterCat !== 'all' && cat.slug !== filterCat) continue;
      cat.items.forEach((item, idx) => {
        if (q && !`${item.name} ${item.slug} ${item.tag}`.toLowerCase().includes(q)) return;
        const imgUrl = resolveProductImgUrl(cat.folder, item.img);
        rows.push(`<tr>
          <td><img class="cms-thumb" src="${esc(imgUrl)}" alt="${esc(item.name)}"></td>
          <th scope="row">
            <div>${esc(item.name)}</div>
            <div class="cms-muted"><code>${esc(item.slug)}</code></div>
          </th>
          <td>${esc(cat.shortTitle)}</td>
          <td><span class="cms-tag-chip ${cat.brandType === 'tbo' ? 'cms-tag-chip--orange' : ''}">${esc(item.tag)}</span></td>
          <td>${(item.specs || []).length} rows</td>
          <td>
            <div class="cms-row-actions">
              <a class="cms-btn cms-btn--ghost cms-btn--sm" href="../products/item.html?cat=${encodeURIComponent(cat.slug)}&amp;item=${encodeURIComponent(item.slug)}" target="_blank" rel="noopener noreferrer">View</a>
              <button type="button" class="cms-btn cms-btn--ghost cms-btn--sm" data-act="move-prod-up" data-cat="${esc(cat.slug)}" data-idx="${idx}" aria-label="Move ${esc(item.name)} up">↑</button>
              <button type="button" class="cms-btn cms-btn--ghost cms-btn--sm" data-act="move-prod-down" data-cat="${esc(cat.slug)}" data-idx="${idx}" aria-label="Move ${esc(item.name)} down">↓</button>
              <button type="button" class="cms-btn cms-btn--ghost cms-btn--sm" data-act="edit-prod" data-cat="${esc(cat.slug)}" data-idx="${idx}">Edit</button>
              <button type="button" class="cms-btn cms-btn--danger cms-btn--sm" data-act="del-prod" data-cat="${esc(cat.slug)}" data-idx="${idx}">Delete</button>
            </div>
          </td>
        </tr>`);
      });
    }
    tbody.innerHTML = rows.length
      ? rows.join('')
      : `<tr><td colspan="6" class="cms-muted">No matching products found.</td></tr>`;
  };

  const renderProjectsTable = () => {
    const tbody = document.getElementById('tbody-projects');
    const countBadge = document.getElementById('nav-count-projects');
    const q = (document.getElementById('filter-project-search')?.value || '').trim().toLowerCase();

    const list = STATE.projectsData.projects;
    if (countBadge) countBadge.textContent = String(list.length);

    const rows = [];
    list.forEach((p, idx) => {
      if (q && !`${p.title} ${p.location} ${p.tag} ${p.scope}`.toLowerCase().includes(q)) return;
      const imgUrl = resolveProjectImgUrl(p.img);
      rows.push(`<tr>
        <td><img class="cms-thumb cms-thumb--cover" src="${esc(imgUrl)}" alt="${esc(p.title)}"></td>
        <th scope="row">
          <div>${esc(p.title)}</div>
          <div class="cms-muted">${esc(p.location)}</div>
        </th>
        <td>
          <div><span class="cms-tag-chip cms-tag-chip--orange">${esc(p.tag)}</span></div>
          <div class="cms-muted">${esc(p.division || '')}</div>
        </td>
        <td>${p.featured ? '<span class="cms-tag-chip cms-tag-chip--orange">Featured</span>' : '—'}</td>
        <td>${(p.gallery || []).length} photo${(p.gallery || []).length === 1 ? '' : 's'}</td>
        <td>
          <div class="cms-row-actions">
            <a class="cms-btn cms-btn--ghost cms-btn--sm" href="../projects/item.html?slug=${encodeURIComponent(p.slug)}" target="_blank" rel="noopener noreferrer">View</a>
            <button type="button" class="cms-btn cms-btn--ghost cms-btn--sm" data-act="move-proj-up" data-idx="${idx}" aria-label="Move ${esc(p.title)} up">↑</button>
            <button type="button" class="cms-btn cms-btn--ghost cms-btn--sm" data-act="move-proj-down" data-idx="${idx}" aria-label="Move ${esc(p.title)} down">↓</button>
            <button type="button" class="cms-btn cms-btn--ghost cms-btn--sm" data-act="edit-proj" data-idx="${idx}">Edit</button>
            <button type="button" class="cms-btn cms-btn--danger cms-btn--sm" data-act="del-proj" data-idx="${idx}">Delete</button>
          </div>
        </td>
      </tr>`);
    });
    tbody.innerHTML = rows.length
      ? rows.join('')
      : `<tr><td colspan="6" class="cms-muted">No matching projects found.</td></tr>`;
  };

  // File Read Helpers
  const readFileAsBase64 = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result);
        const comma = dataUrl.indexOf(',');
        resolve({ dataUrl, contentBase64: dataUrl.slice(comma + 1) });
      };
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });

  const safeFilename = (origName) =>
    origName.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+/, '');

  // Specs Editor inside Product Modal
  const addSpecRowDom = (label = '', value = '') => {
    const list = document.getElementById('prod-specs-list');
    const row = document.createElement('div');
    row.className = 'cms-spec-row';
    row.innerHTML = `
      <input type="text" class="spec-label" placeholder="Spec Label (e.g. Material)" value="${esc(label)}" aria-label="Specification label">
      <input type="text" class="spec-value" placeholder="Value (e.g. AISI 316L Stainless Steel)" value="${esc(value)}" aria-label="Specification value">
      <button type="button" class="cms-btn cms-btn--danger cms-btn--sm" data-remove-spec>Remove</button>
    `;
    list.append(row);
  };

  document.getElementById('prod-specs-list').addEventListener('click', (e) => {
    const btn = e.target.closest?.('[data-remove-spec]');
    if (btn) btn.closest('.cms-spec-row')?.remove();
  });

  document.getElementById('btn-add-spec-row').addEventListener('click', () => addSpecRowDom('', ''));

  // Open Product Modal
  const openProductModal = (catSlug = null, index = null) => {
    const dlg = document.getElementById('product-dialog');
    const titleEl = document.getElementById('product-dialog-title');
    const form = document.getElementById('product-form');
    const specsList = document.getElementById('prod-specs-list');
    form.reset();
    specsList.replaceChildren();

    const activeCatSlug =
      catSlug ||
      (document.getElementById('filter-product-cat').value !== 'all'
        ? document.getElementById('filter-product-cat').value
        : STATE.productsData.categories[0]?.slug);

    const cat = STATE.productsData.categories.find((c) => c.slug === activeCatSlug) || STATE.productsData.categories[0];
    document.getElementById('prod-cat').value = cat.slug;

    if (index !== null && cat.items[index]) {
      const item = cat.items[index];
      STATE.editingProduct = { catSlug: cat.slug, index };
      titleEl.textContent = `Edit Product — ${item.name}`;
      document.getElementById('prod-tag').value = item.tag || '';
      document.getElementById('prod-name').value = item.name || '';
      document.getElementById('prod-slug').value = item.slug || '';
      document.getElementById('prod-desc').value = item.description || '';
      document.getElementById('prod-img-path').value = item.img || '';
      document.getElementById('prod-img-preview').src = resolveProductImgUrl(cat.folder, item.img);
      const specs = item.specs?.length
        ? item.specs
        : [{ label: 'Product Name', value: item.name }, { label: 'Category', value: cat.title }];
      specs.forEach((s) => addSpecRowDom(s.label, s.value));
    } else {
      STATE.editingProduct = null;
      titleEl.textContent = 'Add New Product';
      document.getElementById('prod-tag').value = cat.brandType === 'tbo' ? 'TBO' : 'STRACAU HVAC';
      document.getElementById('prod-desc').value = cat.description || '';
      document.getElementById('prod-img-preview').src = '../assets/images/tabbco-01.png';
      addSpecRowDom('Category', cat.title);
      addSpecRowDom('Brand / Standard', cat.brandType === 'tbo' ? 'TABBCO / TBO Brand' : 'STRACAU Valves France');
    }

    dlg.showModal();
  };

  // Auto-slugify new product & project titles unless manually modified on edit
  document.getElementById('prod-name').addEventListener('input', (e) => {
    if (!STATE.editingProduct) {
      document.getElementById('prod-slug').value = slugify(e.target.value);
    }
  });
  document.getElementById('proj-title').addEventListener('input', (e) => {
    if (STATE.editingProjectIndex === null) {
      document.getElementById('proj-slug').value = slugify(e.target.value);
    }
  });

  // Upload Product Image File
  document.getElementById('prod-img-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const catSlug = document.getElementById('prod-cat').value;
    const cat = STATE.productsData.categories.find((c) => c.slug === catSlug) || STATE.productsData.categories[0];
    const cleanName = safeFilename(file.name);
    const repoRel = `assets/images/products/${cat.folder}/${cleanName}`;
    const { dataUrl, contentBase64 } = await readFileAsBase64(file);
    STATE.queuedFiles.set(repoRel, { repoPath: repoRel, contentBase64, dataUrl });
    document.getElementById('prod-img-path').value = cleanName;
    document.getElementById('prod-img-preview').src = dataUrl;
    markDirty(true);
    showToast(`Staged ${repoRel} for publishing.`);
  });

  // Submit Product Form
  document.getElementById('product-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (!form.checkValidity()) {
      form.querySelector(':invalid')?.focus();
      return;
    }

    const targetCatSlug = document.getElementById('prod-cat').value;
    const targetCat = STATE.productsData.categories.find((c) => c.slug === targetCatSlug);
    if (!targetCat) return;

    const specs = [...document.querySelectorAll('#prod-specs-list .cms-spec-row')]
      .map((row) => ({
        label: row.querySelector('.spec-label').value.trim(),
        value: row.querySelector('.spec-value').value.trim()
      }))
      .filter((s) => s.label && s.value);

    const payload = {
      id: `${targetCat.slug}-${Date.now()}`,
      slug: document.getElementById('prod-slug').value.trim(),
      name: document.getElementById('prod-name').value.trim(),
      img: document.getElementById('prod-img-path').value.trim(),
      tag: document.getElementById('prod-tag').value.trim(),
      description: document.getElementById('prod-desc').value.trim(),
      specs
    };

    if (STATE.editingProduct) {
      const oldCat = STATE.productsData.categories.find((c) => c.slug === STATE.editingProduct.catSlug);
      const oldItem = oldCat?.items[STATE.editingProduct.index];
      payload.id = oldItem?.id || payload.id;
      if (oldCat && oldCat.slug === targetCat.slug) {
        oldCat.items[STATE.editingProduct.index] = payload;
      } else {
        if (oldCat) oldCat.items.splice(STATE.editingProduct.index, 1);
        targetCat.items.push(payload);
      }
      showToast(`Updated product "${payload.name}".`);
    } else {
      targetCat.items.push(payload);
      showToast(`Added product "${payload.name}" to ${targetCat.title}.`);
    }

    STATE.productsData.updatedAt = new Date().toISOString();
    markDirty(true);
    populateCategorySelects();
    renderProductsTable();
    document.getElementById('product-dialog').close();
  });

  // Project Gallery Editor
  let tempProjectGallery = [];
  const renderProjectGalleryEditor = () => {
    const grid = document.getElementById('proj-gallery-list');
    if (!tempProjectGallery.length) {
      grid.innerHTML = `<p class="cms-muted">No gallery photos added yet.</p>`;
      return;
    }
    grid.innerHTML = tempProjectGallery
      .map((g, idx) => {
        const src = typeof g === 'string' ? g : g.src;
        const preview = resolveProjectImgUrl(src);
        return `<div class="cms-gallery-tile">
          <img src="${esc(preview)}" alt="Project gallery ${idx + 1}">
          <button type="button" data-remove-gallery="${idx}">Remove</button>
        </div>`;
      })
      .join('');
  };

  document.getElementById('proj-gallery-list').addEventListener('click', (e) => {
    const btn = e.target.closest?.('[data-remove-gallery]');
    if (!btn) return;
    tempProjectGallery.splice(Number(btn.dataset.removeGallery), 1);
    renderProjectGalleryEditor();
  });

  document.getElementById('proj-img-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const cleanName = safeFilename(file.name);
    const repoRel = `assets/images/projects/${cleanName}`;
    const { dataUrl, contentBase64 } = await readFileAsBase64(file);
    STATE.queuedFiles.set(repoRel, { repoPath: repoRel, contentBase64, dataUrl });
    document.getElementById('proj-img-path').value = cleanName;
    document.getElementById('proj-img-preview').src = dataUrl;
    markDirty(true);
    showToast(`Staged ${repoRel} for publishing.`);
  });

  document.getElementById('proj-gallery-file').addEventListener('change', async (e) => {
    const files = [...(e.target.files || [])];
    for (const file of files) {
      const cleanName = safeFilename(file.name);
      const repoRel = `assets/images/projects/${cleanName}`;
      const { dataUrl, contentBase64 } = await readFileAsBase64(file);
      STATE.queuedFiles.set(repoRel, { repoPath: repoRel, contentBase64, dataUrl });
      tempProjectGallery.push({ src: cleanName, caption: cleanName });
    }
    markDirty(true);
    renderProjectGalleryEditor();
    showToast(`Staged ${files.length} gallery image(s).`);
  });

  const openProjectModal = (index = null) => {
    const dlg = document.getElementById('project-dialog');
    const titleEl = document.getElementById('project-dialog-title');
    const form = document.getElementById('project-form');
    form.reset();

    if (index !== null && STATE.projectsData.projects[index]) {
      const p = STATE.projectsData.projects[index];
      STATE.editingProjectIndex = index;
      titleEl.textContent = `Edit Project — ${p.title}`;
      document.getElementById('proj-title').value = p.title || '';
      document.getElementById('proj-slug').value = p.slug || '';
      document.getElementById('proj-tag').value = p.tag || '';
      document.getElementById('proj-location').value = p.location || '';
      document.getElementById('proj-division').value = p.division || '';
      document.getElementById('proj-scope').value = p.scope || '';
      document.getElementById('proj-featured').checked = Boolean(p.featured);
      document.getElementById('proj-img-path').value = p.img || '';
      document.getElementById('proj-img-preview').src = resolveProjectImgUrl(p.img);
      tempProjectGallery = [...(p.gallery || [])];
    } else {
      STATE.editingProjectIndex = null;
      titleEl.textContent = 'Add New Project';
      document.getElementById('proj-tag').value = 'New Capital';
      document.getElementById('proj-division').value = 'TABBCO – TBO Brand';
      document.getElementById('proj-img-preview').src = '../assets/images/division-contracting.jpg';
      tempProjectGallery = [];
    }
    renderProjectGalleryEditor();
    dlg.showModal();
  };

  document.getElementById('project-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (!form.checkValidity()) {
      form.querySelector(':invalid')?.focus();
      return;
    }

    const payload = {
      id: `proj-${Date.now()}`,
      slug: document.getElementById('proj-slug').value.trim(),
      title: document.getElementById('proj-title').value.trim(),
      tag: document.getElementById('proj-tag').value.trim(),
      location: document.getElementById('proj-location').value.trim(),
      division: document.getElementById('proj-division').value.trim(),
      scope: document.getElementById('proj-scope').value.trim(),
      img: document.getElementById('proj-img-path').value.trim(),
      featured: document.getElementById('proj-featured').checked,
      gallery: [...tempProjectGallery]
    };

    if (STATE.editingProjectIndex !== null) {
      payload.id = STATE.projectsData.projects[STATE.editingProjectIndex].id || payload.id;
      STATE.projectsData.projects[STATE.editingProjectIndex] = payload;
      showToast(`Updated project "${payload.title}".`);
    } else {
      STATE.projectsData.projects.push(payload);
      showToast(`Added project "${payload.title}".`);
    }

    STATE.projectsData.updatedAt = new Date().toISOString();
    markDirty(true);
    renderProjectsTable();
    document.getElementById('project-dialog').close();
  });

  // Table Row Actions (Products & Projects)
  document.getElementById('tbody-products').addEventListener('click', async (e) => {
    const btn = e.target.closest?.('button[data-act]');
    if (!btn) return;
    const cat = STATE.productsData.categories.find((c) => c.slug === btn.dataset.cat);
    const idx = Number(btn.dataset.idx);
    if (!cat || !cat.items[idx]) return;

    const act = btn.dataset.act;
    if (act === 'edit-prod') return openProductModal(cat.slug, idx);
    if (act === 'move-prod-up' && idx > 0) {
      [cat.items[idx - 1], cat.items[idx]] = [cat.items[idx], cat.items[idx - 1]];
      markDirty(true);
      renderProductsTable();
    } else if (act === 'move-prod-down' && idx < cat.items.length - 1) {
      [cat.items[idx + 1], cat.items[idx]] = [cat.items[idx], cat.items[idx + 1]];
      markDirty(true);
      renderProductsTable();
    } else if (act === 'del-prod') {
      const ok = await confirmDelete(`Delete "${cat.items[idx].name}" from ${cat.title}?`);
      if (!ok) return;
      cat.items.splice(idx, 1);
      STATE.productsData.updatedAt = new Date().toISOString();
      markDirty(true);
      populateCategorySelects();
      renderProductsTable();
      showToast('Product removed.');
    }
  });

  document.getElementById('tbody-projects').addEventListener('click', async (e) => {
    const btn = e.target.closest?.('button[data-act]');
    if (!btn) return;
    const list = STATE.projectsData.projects;
    const idx = Number(btn.dataset.idx);
    if (!list[idx]) return;

    const act = btn.dataset.act;
    if (act === 'edit-proj') return openProjectModal(idx);
    if (act === 'move-proj-up' && idx > 0) {
      [list[idx - 1], list[idx]] = [list[idx], list[idx - 1]];
      markDirty(true);
      renderProjectsTable();
    } else if (act === 'move-proj-down' && idx < list.length - 1) {
      [list[idx + 1], list[idx]] = [list[idx], list[idx + 1]];
      markDirty(true);
      renderProjectsTable();
    } else if (act === 'del-proj') {
      const ok = await confirmDelete(`Delete project "${list[idx].title}"?`);
      if (!ok) return;
      list.splice(idx, 1);
      STATE.projectsData.updatedAt = new Date().toISOString();
      markDirty(true);
      renderProjectsTable();
      showToast('Project removed.');
    }
  });

  // Tab & Filter Listeners
  document.querySelectorAll('.cms-nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetTab = btn.dataset.tab;
      document.querySelectorAll('.cms-nav-btn').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        if (active) b.setAttribute('aria-current', 'page');
        else b.removeAttribute('aria-current');
      });
      document.getElementById('panel-products').hidden = targetTab !== 'products';
      document.getElementById('panel-projects').hidden = targetTab !== 'projects';
    });
  });

  document.getElementById('filter-product-cat').addEventListener('change', renderProductsTable);
  document.getElementById('filter-product-search').addEventListener('input', renderProductsTable);
  document.getElementById('filter-project-search').addEventListener('input', renderProjectsTable);
  document.getElementById('btn-add-product').addEventListener('click', () => openProductModal());
  document.getElementById('btn-add-project').addEventListener('click', () => openProjectModal());

  // Publishing Mode 1: Local Node Dev Server (/api/publish-local)
  const publishLocalServer = async () => {
    const res = await fetch('/api/publish-local', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productsData: STATE.productsData,
        projectsData: STATE.projectsData,
        files: [...STATE.queuedFiles.values()]
      })
    });
    if (!res.ok) throw new Error(await res.text());
    return res.json();
  };

  // Publishing Mode 2: GitHub Contents REST API
  const utf8ToBase64 = (str) => {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    bytes.forEach((b) => (bin += String.fromCharCode(b)));
    return btoa(bin);
  };

  const githubUpsertFile = async (cfg, repoPath, contentBase64, message) => {
    const apiBase = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${repoPath}`;
    const headers = {
      Authorization: `Bearer ${cfg.token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json'
    };

    let sha;
    const check = await fetch(`${apiBase}?ref=${encodeURIComponent(cfg.branch)}`, { headers });
    if (check.ok) {
      const existing = await check.json();
      sha = existing.sha;
    }

    const putRes = await fetch(apiBase, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        message,
        content: contentBase64,
        branch: cfg.branch,
        ...(sha ? { sha } : {})
      })
    });
    if (!putRes.ok) {
      const errText = await putRes.text();
      throw new Error(`GitHub PUT failed (${repoPath}): ${putRes.status} ${errText}`);
    }
  };

  const publishGithub = async () => {
    const cfg = getGithubConfig();
    if (!cfg.token) {
      document.getElementById('github-dialog').showModal();
      showToast('Enter your GitHub Personal Access Token to publish directly to GitHub.');
      return false;
    }
    for (const file of STATE.queuedFiles.values()) {
      await githubUpsertFile(cfg, file.repoPath, file.contentBase64, `CMS: Upload image ${file.repoPath}`);
    }
    await githubUpsertFile(
      cfg,
      'data/products.json',
      utf8ToBase64(JSON.stringify(STATE.productsData, null, 2)),
      'CMS: Update products.json'
    );
    await githubUpsertFile(
      cfg,
      'data/projects.json',
      utf8ToBase64(JSON.stringify(STATE.projectsData, null, 2)),
      'CMS: Update projects.json'
    );
    return true;
  };

  // Publishing Mode 3: Browser File System Access API (Save to PC Folder)
  const writeRepoFileToDir = async (rootDir, repoPath, uint8Bytes) => {
    const parts = repoPath.split('/');
    let dir = rootDir;
    for (let i = 0; i < parts.length - 1; i++) {
      dir = await dir.getDirectoryHandle(parts[i], { create: true });
    }
    const handle = await dir.getFileHandle(parts[parts.length - 1], { create: true });
    const writable = await handle.createWritable();
    await writable.write(uint8Bytes);
    await writable.close();
  };

  const base64ToUint8 = (b64) => {
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  };

  document.getElementById('btn-save-folder').addEventListener('click', async () => {
    if (!('showDirectoryPicker' in window)) {
      showToast('Folder Picker unavailable in this browser. Use Local Server (start-cms-local.bat) or Download JSON.');
      return;
    }
    try {
      const rootDir = await window.showDirectoryPicker({ mode: 'readwrite' });
      const enc = new TextEncoder();
      for (const file of STATE.queuedFiles.values()) {
        await writeRepoFileToDir(rootDir, file.repoPath, base64ToUint8(file.contentBase64));
      }
      await writeRepoFileToDir(rootDir, 'data/products.json', enc.encode(JSON.stringify(STATE.productsData, null, 2)));
      await writeRepoFileToDir(rootDir, 'data/projects.json', enc.encode(JSON.stringify(STATE.projectsData, null, 2)));
      STATE.queuedFiles.clear();
      markDirty(false);
      showToast('Saved products.json, projects.json, and uploaded images directly into your local folder!');
    } catch (err) {
      if (err.name !== 'AbortError') showToast(`Save error: ${err.message}`);
    }
  });

  // Export JSON Files Fallback
  const triggerDownload = (filename, content) => {
    const blob = new Blob([content], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  document.getElementById('btn-download-json').addEventListener('click', () => {
    triggerDownload('products.json', JSON.stringify(STATE.productsData, null, 2));
    triggerDownload('projects.json', JSON.stringify(STATE.projectsData, null, 2));
    showToast('Downloaded products.json & projects.json.');
  });

  // Primary Publish Handler
  document.getElementById('btn-publish-primary').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      let publishedLocal = false;
      let publishedGh = false;

      if (STATE.localServerAvailable) {
        await publishLocalServer();
        publishedLocal = true;
      }

      const cfg = getGithubConfig();
      if (cfg.token) {
        publishedGh = await publishGithub();
      } else if (!STATE.localServerAvailable) {
        await publishGithub();
        btn.disabled = false;
        return;
      }

      STATE.queuedFiles.clear();
      markDirty(false);
      renderProductsTable();
      renderProjectsTable();

      if (publishedLocal && publishedGh) showToast('Saved locally AND published commit to GitHub!');
      else if (publishedLocal) showToast('Saved locally to data/products.json, data/projects.json & assets!');
      else if (publishedGh) showToast('Published directly to GitHub! GitHub Pages will reflect updates shortly.');
    } catch (err) {
      showToast(`Publish error: ${err.message}`);
    } finally {
      btn.disabled = false;
    }
  });

  // GitHub Settings Modal
  document.getElementById('btn-open-github-settings').addEventListener('click', () => {
    const cfg = getGithubConfig();
    document.getElementById('gh-owner').value = cfg.owner || 'mr-desi9n';
    document.getElementById('gh-repo').value = cfg.repo || 'tbbco-eg';
    document.getElementById('gh-branch').value = cfg.branch || 'main';
    document.getElementById('gh-token').value = cfg.token || '';
    document.getElementById('github-dialog').showModal();
  });

  document.getElementById('btn-toggle-token').addEventListener('click', (e) => {
    const inp = document.getElementById('gh-token');
    const pressed = e.currentTarget.getAttribute('aria-pressed') === 'true';
    const next = !pressed;
    inp.type = next ? 'text' : 'password';
    e.currentTarget.setAttribute('aria-pressed', String(next));
    e.currentTarget.textContent = next ? 'Hide' : 'Show';
  });

  document.getElementById('github-form').addEventListener('submit', (e) => {
    e.preventDefault();
    saveGithubConfig({
      owner: document.getElementById('gh-owner').value.trim() || 'mr-desi9n',
      repo: document.getElementById('gh-repo').value.trim() || 'tbbco-eg',
      branch: document.getElementById('gh-branch').value.trim() || 'main',
      token: document.getElementById('gh-token').value.trim()
    });
    updateEnvironmentBadge();
    document.getElementById('github-dialog').close();
    showToast('GitHub publishing settings saved.');
  });

  setupDialogs();
  loadData().catch((err) => showToast(`Failed loading CMS JSON: ${err.message}`));
})();
