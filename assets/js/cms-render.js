/* ==========================================================================
   TABBCO CMS Client Renderer
   Hydrates Home, Products, Category Grids, Projects & Dynamic Detail Pages
   from /data/products.json and /data/projects.json
   ========================================================================== */

(() => {
  'use strict';

  const root = document.body?.dataset.cmsRoot || '';

  const esc = (str) =>
    String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const resolveProductImg = (catFolder, imgVal) => {
    if (!imgVal) return `${root}assets/images/tabbco-01.png`;
    if (/^(https?:|data:|\/)/i.test(imgVal)) return imgVal;
    if (imgVal.startsWith('assets/')) return `${root}${imgVal}`;
    return `${root}assets/images/products/${catFolder}/${imgVal}`;
  };

  const resolveProjectImg = (imgVal) => {
    if (!imgVal) return `${root}assets/images/division-contracting.jpg`;
    if (/^(https?:|data:|\/)/i.test(imgVal)) return imgVal;
    if (imgVal.startsWith('assets/')) return `${root}${imgVal}`;
    return `${root}assets/images/projects/${imgVal}`;
  };

  const fetchJson = async (rel) => {
    const res = await fetch(`${root}${rel}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${rel}`);
    return res.json();
  };

  const renderHomeCategories = (container, categories) => {
    container.innerHTML = categories
      .map((cat, idx) => {
        const imgSrc = resolveProductImg(cat.folder, cat.bannerImgFile || cat.items?.[0]?.img);
        const badge =
          cat.brandType === 'tbo'
            ? `<span class="card__brand-badge"><img src="${root}assets/images/brands/tbo-logo.jpg" alt="TBO Brand"></span>`
            : '';
        return `            <article class="card" role="group" aria-roledescription="slide" aria-label="${idx + 1} of ${categories.length}" data-marker-name="Go to ${esc(cat.title)}">
              <div class="card__media card__media--contain">
                ${badge}
                <img src="${esc(imgSrc)}" alt="${esc(cat.title)}" loading="lazy" width="600" height="400">
              </div>
              <div class="card__body">
                <h3 class="card__title">${esc(cat.title)}</h3>
                <p class="card__text">${esc(cat.description)}</p>
                <div class="card__footer">
                  <a href="${root}products/${esc(cat.slug)}.html" class="btn btn--primary btn--sm">Browse Category</a>
                </div>
              </div>
            </article>`;
      })
      .join('\n');
    window.TabbcoCarouselRefresh?.();
  };

  const renderAllCategories = (container, categories) => {
    container.innerHTML = categories
      .map((cat) => {
        const imgSrc = resolveProductImg(cat.folder, cat.bannerImgFile || cat.items?.[0]?.img);
        const badge =
          cat.brandType === 'tbo'
            ? `<span class="card__brand-badge"><img src="${root}assets/images/brands/tbo-logo.jpg" alt="TBO Brand"></span>`
            : '';
        return `          <article class="card reveal is-visible">
            <div class="card__media card__media--contain">
              ${badge}
              <img src="${esc(imgSrc)}" alt="${esc(cat.title)}" loading="lazy" width="600" height="400">
            </div>
            <div class="card__body">
              <h2 class="card__title" style="font-size:1.25rem;">${esc(cat.title)}</h2>
              <p class="card__text">${esc(cat.description)}</p>
              <div class="card__footer">
                <a href="${root}products/${esc(cat.slug)}.html" class="btn btn--primary btn--sm">View ${cat.items.length} Products</a>
              </div>
            </div>
          </article>`;
      })
      .join('\n');
  };

  const renderCategoryProducts = (container, cat) => {
    if (!cat) return;
    const countEl = document.querySelector('[data-cms-category-count]');
    if (countEl) countEl.textContent = `${cat.title} (${cat.items.length})`;

    container.innerHTML = cat.items
      .map((item) => {
        const imgSrc = resolveProductImg(cat.folder, item.img);
        const cornerBadge =
          cat.brandType === 'tbo'
            ? `<span class="card__brand-badge"><img src="${root}assets/images/brands/tbo-logo.jpg" alt="TBO Brand"></span>`
            : '';
        return `          <article class="card reveal is-visible">
            <div class="card__media card__media--contain">
              ${cornerBadge}
              <button type="button" class="lightbox-trigger" data-lightbox-src="${esc(imgSrc)}" data-lightbox-alt="${esc(item.name)}" aria-label="View ${esc(item.name)} fullscreen">
                <img src="${esc(imgSrc)}" alt="${esc(item.name)}" width="500" height="350">
                <span class="lightbox-trigger__hint" aria-hidden="true">Fullscreen</span>
              </button>
            </div>
            <div class="card__body">
              <h3 class="card__title">${esc(item.name)}</h3>
              <div class="card__footer">
                <a href="${root}products/item.html?cat=${encodeURIComponent(cat.slug)}&amp;item=${encodeURIComponent(item.slug)}" class="btn btn--primary btn--sm">Details</a>
              </div>
            </div>
          </article>`;
      })
      .join('\n');
  };

  const renderProjectsGrid = (container, projects, limit = 0, btnClass = 'btn--primary') => {
    const list = limit > 0 ? projects.slice(0, limit) : projects;
    container.innerHTML = list
      .map((p) => {
        const imgSrc = resolveProjectImg(p.img);
        const label = limit > 0 ? 'Project Details' : 'View Project';
        return `          <article class="card reveal is-visible">
            <div class="card__media">
              <img src="${esc(imgSrc)}" alt="${esc(p.title)}" loading="lazy" width="800" height="500">
              <span class="card__tag">${esc(p.tag)}</span>
            </div>
            <div class="card__body">
              <h3 class="card__title">${esc(p.title)}</h3>
              <p class="card__text">${esc(p.scope)}</p>
              <div class="card__footer">
                <a href="${root}projects/item.html?slug=${encodeURIComponent(p.slug)}" class="btn ${btnClass} btn--sm">${label}</a>
              </div>
            </div>
          </article>`;
      })
      .join('\n');
  };

  const renderProductDetail = (target, categories, catSlug, itemSlug) => {
    const cat = categories.find((c) => c.slug === catSlug) || categories[0];
    const item = cat?.items.find((it) => it.slug === itemSlug) || cat?.items[0];
    if (!cat || !item) return;

    document.title = `${item.name} - ${cat.title} | TABBCO`;

    const bannerTitle = document.querySelector('.page-banner__title');
    const bannerLead = document.querySelector('.page-banner__lead');
    const bannerBg = document.querySelector('.page-banner__bg');
    const breadcrumbs = document.querySelector('.breadcrumbs');
    if (bannerBg) bannerBg.src = `${root}${cat.coverImg}`;
    if (bannerTitle) bannerTitle.textContent = item.name;
    if (bannerLead) bannerLead.textContent = `${cat.title} — Technical overview and product specifications.`;
    if (breadcrumbs) {
      breadcrumbs.innerHTML = `
        <a href="${root}index.html">Home</a>
        <span class="breadcrumbs__sep" aria-hidden="true">/</span>
        <a href="${root}products.html">Products</a>
        <span class="breadcrumbs__sep" aria-hidden="true">/</span>
        <a href="${root}products/${esc(cat.slug)}.html">${esc(cat.title)}</a>
        <span class="breadcrumbs__sep" aria-hidden="true">/</span>
        <span aria-current="page">${esc(item.name)}</span>
      `;
    }

    const imgSrc = resolveProductImg(cat.folder, item.img);
    const brandBlock =
      cat.brandType === 'tbo'
        ? `<div style="margin-bottom:1rem;"><img src="${root}assets/images/brands/tbo-logo.jpg" alt="TBO Brand" style="height:36px;width:auto;"></div>`
        : `<div class="product-detail-meta"><span class="spec-badge">${esc(item.tag)}</span><span class="spec-badge">${esc(cat.title)}</span></div>`;

    const descParagraphs =
      Array.isArray(item.descriptionParagraphs) && item.descriptionParagraphs.length
        ? item.descriptionParagraphs.map((p) => `<p class="card__text" style="font-size:1rem;">${esc(p)}</p>`).join('\n')
        : `<p class="card__text" style="font-size:1rem;">${esc(item.description || 'Engineered to international standards with full consultant submittals and quality verification.')}</p>`;

    const specsRows =
      Array.isArray(item.specs) && item.specs.length
        ? item.specs
        : [
            { label: 'Product Name', value: item.name },
            { label: 'Category', value: cat.title },
            { label: 'Brand', value: cat.brandType === 'tbo' ? 'TABBCO / TBO Brand' : 'STRACAU Valves France' },
            { label: 'Application', value: cat.description }
          ];

    target.innerHTML = `
      <div class="product-detail-grid">
        <div class="product-detail-media reveal is-visible" style="padding:1.25rem;">
          <button type="button" class="lightbox-trigger" data-lightbox-src="${esc(imgSrc)}" data-lightbox-alt="${esc(item.name)}" aria-label="View ${esc(item.name)} fullscreen">
            <img src="${esc(imgSrc)}" alt="${esc(item.name)}" style="object-fit:contain;background:#fff;">
            <span class="lightbox-trigger__hint" aria-hidden="true">Click for Fullscreen</span>
          </button>
        </div>

        <div class="reveal is-visible">
          ${brandBlock}
          <h2 style="margin-bottom:0.75rem;">${esc(item.name)}</h2>
          ${descParagraphs}

          <table class="spec-table">
            <caption>Technical Specifications</caption>
            <tbody>
              ${specsRows
                .map(
                  (row) => `<tr>
                <th scope="row">${esc(row.label)}</th>
                <td>${esc(row.value)}</td>
              </tr>`
                )
                .join('\n              ')}
            </tbody>
          </table>

          <div style="display:flex;gap:0.75rem;flex-wrap:wrap;margin-top:1.25rem;">
            <a href="${root}products/${esc(cat.slug)}.html" class="btn btn--outline-dark">&larr; Back to ${esc(cat.title)}</a>
            <a href="${root}contact.html?product=${encodeURIComponent(item.name)}" class="btn btn--primary">Technical Inquiry</a>
          </div>
        </div>
      </div>`;
  };

  const renderProjectDetail = (target, projects, slug) => {
    const project = projects.find((p) => p.slug === slug) || projects[0];
    if (!project) return;

    document.title = `${project.title} | TABBCO Projects`;

    const imgSrc = resolveProjectImg(project.img);
    const bannerBg = document.querySelector('.page-banner__bg');
    const bannerTitle = document.querySelector('.page-banner__title');
    const bannerLead = document.querySelector('.page-banner__lead');
    const breadcrumbs = document.querySelector('.breadcrumbs');
    if (bannerBg) bannerBg.src = imgSrc;
    if (bannerTitle) bannerTitle.textContent = project.title;
    if (bannerLead) bannerLead.textContent = project.scope;
    if (breadcrumbs) {
      breadcrumbs.innerHTML = `
        <a href="${root}index.html">Home</a>
        <span class="breadcrumbs__sep" aria-hidden="true">/</span>
        <a href="${root}projects.html">Projects</a>
        <span class="breadcrumbs__sep" aria-hidden="true">/</span>
        <span aria-current="page">${esc(project.title)}</span>
      `;
    }

    const gallery = Array.isArray(project.gallery) ? project.gallery : [];
    const galleryHtml = gallery.length
      ? gallery
          .map((g, i) => {
            const gSrc = resolveProjectImg(typeof g === 'string' ? g : g.src);
            const gCap = typeof g === 'string' ? `${project.title} - Photo ${i + 1}` : g.caption || project.title;
            return `<div class="project-gallery-card">
              <button type="button" class="lightbox-trigger" data-lightbox-src="${esc(gSrc)}" data-lightbox-alt="${esc(gCap)}" aria-label="View ${esc(gCap)} fullscreen">
                <img src="${esc(gSrc)}" alt="${esc(gCap)}" loading="lazy">
                <span class="lightbox-trigger__hint" aria-hidden="true">Fullscreen</span>
              </button>
            </div>`;
          })
          .join('\n')
      : [1, 2, 3]
          .map(
            (n) => `<div class="placeholder-slot">
              <strong>Project Photo 0${n}</strong>
              <span>Images will be added later</span>
            </div>`
          )
          .join('\n');

    target.innerHTML = `
      <div class="product-detail-grid">
        <div class="product-detail-media reveal is-visible">
          <button type="button" class="lightbox-trigger" data-lightbox-src="${esc(imgSrc)}" data-lightbox-alt="${esc(project.title)}" aria-label="View ${esc(project.title)} fullscreen">
            <img src="${esc(imgSrc)}" alt="${esc(project.title)}">
            <span class="lightbox-trigger__hint" aria-hidden="true">Click for Fullscreen</span>
          </button>
        </div>

        <div class="reveal is-visible">
          <div class="product-detail-meta">
            <span class="spec-badge">${esc(project.tag)}</span>
            <span class="spec-badge">${esc(project.location)}</span>
          </div>
          <h2 style="margin-bottom:0.75rem;">Project Overview &amp; Scope</h2>
          <p class="card__text" style="font-size:1rem;">${esc(project.scope)}</p>
          ${project.division ? `<p class="card__text" style="font-size:1rem;color:var(--color-gray-500);">Executed Division / Brand: ${esc(project.division)}</p>` : ''}

          <table class="spec-table">
            <caption>Project Summary</caption>
            <tbody>
              <tr>
                <th scope="row">Project Name</th>
                <td>${esc(project.title)}</td>
              </tr>
              <tr>
                <th scope="row">Location</th>
                <td>${esc(project.location)}</td>
              </tr>
              <tr>
                <th scope="row">Brand / Division</th>
                <td>${esc(project.division || 'TABBCO Engineering & Contracting')}</td>
              </tr>
              <tr>
                <th scope="row">Scope of Work</th>
                <td>${esc(project.scope)}</td>
              </tr>
            </tbody>
          </table>

          <div style="display:flex;gap:0.75rem;flex-wrap:wrap;margin-top:1.25rem;">
            <a href="${root}projects.html" class="btn btn--outline-dark">&larr; Back to All Projects</a>
            <a href="${root}contact.html" class="btn btn--primary">Inquire About Similar Scope</a>
          </div>
        </div>
      </div>

      <div style="margin-top:3.5rem;">
        <span class="section-kicker">Site Gallery</span>
        <h2 class="section-title">Project Gallery</h2>
        <p class="section-lead">${gallery.length ? 'Select any site photograph to view fullscreen.' : 'Additional project images will be added later.'}</p>
        <div class="project-gallery-placeholder">
          ${galleryHtml}
        </div>
      </div>`;
  };

  const boot = async () => {
    const needsProducts =
      document.querySelector('[data-cms-home-categories]') ||
      document.querySelector('[data-cms-all-categories]') ||
      document.querySelector('[data-cms-category-grid]') ||
      document.querySelector('[data-cms-product-detail]') ||
      document.querySelector('[data-cms-stat-products]');

    const needsProjects =
      document.querySelector('[data-cms-home-projects]') ||
      document.querySelector('[data-cms-projects-grid]') ||
      document.querySelector('[data-cms-project-detail]') ||
      document.querySelector('[data-cms-stat-projects]');

    try {
      const [productsData, projectsData] = await Promise.all([
        needsProducts ? fetchJson('data/products.json') : null,
        needsProjects ? fetchJson('data/projects.json') : null
      ]);

      if (productsData?.categories) {
        const cats = productsData.categories;
        const totalItems = cats.reduce((acc, c) => acc + (c.items?.length || 0), 0);
        const statProd = document.querySelector('[data-cms-stat-products]');
        if (statProd) statProd.textContent = `${totalItems}+`;

        const homeCatEl = document.querySelector('[data-cms-home-categories]');
        if (homeCatEl) renderHomeCategories(homeCatEl, cats);

        const allCatEl = document.querySelector('[data-cms-all-categories]');
        if (allCatEl) renderAllCategories(allCatEl, cats);

        const catGridEl = document.querySelector('[data-cms-category-grid]');
        if (catGridEl) {
          const slug = catGridEl.dataset.cmsCategoryGrid;
          renderCategoryProducts(catGridEl, cats.find((c) => c.slug === slug));
        }

        const pdEl = document.querySelector('[data-cms-product-detail]');
        if (pdEl) {
          const qs = new URLSearchParams(window.location.search);
          let catSlug = qs.get('cat');
          let itemSlug = qs.get('item');
          if ((!catSlug || !itemSlug) && pdEl.dataset.cmsProductDetail.includes(':')) {
            [catSlug, itemSlug] = pdEl.dataset.cmsProductDetail.split(':');
          }
          renderProductDetail(pdEl, cats, catSlug, itemSlug);
        }
      }

      if (projectsData?.projects) {
        const projects = projectsData.projects;
        const statProj = document.querySelector('[data-cms-stat-projects]');
        if (statProj) statProj.textContent = `${projects.length}+`;

        const homeProjEl = document.querySelector('[data-cms-home-projects]');
        if (homeProjEl) {
          const featured = projects.filter((p) => p.featured);
          renderProjectsGrid(homeProjEl, featured.length ? featured : projects, 3, 'btn--outline-dark');
        }

        const projGridEl = document.querySelector('[data-cms-projects-grid]');
        if (projGridEl) renderProjectsGrid(projGridEl, projects, 0, 'btn--primary');

        const pjEl = document.querySelector('[data-cms-project-detail]');
        if (pjEl) {
          const qs = new URLSearchParams(window.location.search);
          const slug = qs.get('slug') || pjEl.dataset.cmsProjectDetail;
          renderProjectDetail(pjEl, projects, slug);
        }
      }
    } catch {
      // Static HTML fallback already rendered cleanly if offline/file:// protocol
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
