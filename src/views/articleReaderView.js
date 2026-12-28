const SRC_LABEL = {
  'official-zh': '官方中文原文',
  'solrelay-zh': '站内中文译文',
  'auto-zh': '自动中文译文',
  'editorial-guide': '编辑精选攻略',
};

function formatInline(raw, escapeHtml, safeUrl) {
  let text = escapeHtml(raw);
  text = text.replace(/`([^`]+)`/g, '<code>$1</code>');
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, label, rawHref) => {
    const clean = safeUrl(rawHref);
    return clean
      ? `<a href="${escapeHtml(clean)}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`
      : label;
  });
  return text;
}

export function renderSafeMarkdown(md, { escapeHtml, safeUrl, skipFirstH2 = false } = {}) {
  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let inUl = false;
  let inOl = false;
  let skippedH2 = false;

  const closeLists = () => {
    if (inUl) { out.push('</ul>'); inUl = false; }
    if (inOl) { out.push('</ol>'); inOl = false; }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      closeLists();
      continue;
    }
    if (/^---+$/.test(line)) {
      closeLists();
      out.push('<hr>');
      continue;
    }
    if (line.startsWith('#### ')) {
      closeLists();
      out.push(`<h5>${formatInline(line.slice(5), escapeHtml, safeUrl)}</h5>`);
      continue;
    }
    if (line.startsWith('### ')) {
      closeLists();
      out.push(`<h4>${formatInline(line.slice(4), escapeHtml, safeUrl)}</h4>`);
      continue;
    }
    if (line.startsWith('## ')) {
      closeLists();
      if (skipFirstH2 && !skippedH2) {
        skippedH2 = true;
        continue;
      }
      out.push(`<h3>${formatInline(line.slice(3), escapeHtml, safeUrl)}</h3>`);
      continue;
    }
    if (line.startsWith('> ')) {
      closeLists();
      out.push(`<blockquote>${formatInline(line.slice(2), escapeHtml, safeUrl)}</blockquote>`);
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      if (inOl) { out.push('</ol>'); inOl = false; }
      if (!inUl) { out.push('<ul>'); inUl = true; }
      out.push(`<li>${formatInline(line.replace(/^[-*]\s+/, ''), escapeHtml, safeUrl)}</li>`);
      continue;
    }
    if (/^\d+\.\s+/.test(line)) {
      if (inUl) { out.push('</ul>'); inUl = false; }
      if (!inOl) { out.push('<ol>'); inOl = true; }
      out.push(`<li>${formatInline(line.replace(/^\d+\.\s+/, ''), escapeHtml, safeUrl)}</li>`);
      continue;
    }
    closeLists();
    out.push(`<p>${formatInline(line, escapeHtml, safeUrl)}</p>`);
  }
  closeLists();
  return out.join('\n');
}

export function createArticleReaderView({ rootEl, utils }) {
  const { escapeHtml, safeUrl } = utils;
  let currentList = [];
  let currentIndex = -1;

  function close() {
    currentIndex = -1;
    rootEl.classList.remove('is-open');
    rootEl.setAttribute('aria-hidden', 'true');
  }

  function renderCurrent() {
    const item = currentList[currentIndex];
    if (!item) {
      close();
      return;
    }
    const officialHref = safeUrl(item.url);
    const githubHref = safeUrl(item.githubArticleUrl);
    const srcLabel = SRC_LABEL[item.translationSource] || '中文译文';
    const bodyHtml = item.contentMd
      ? renderSafeMarkdown(item.contentMd, { escapeHtml, safeUrl, skipFirstH2: true })
      : `<p>${escapeHtml(item.summary || '暂无正文内容，请点击下方按钮查看官方原文。')}</p>`;

    const hasPrev = currentIndex > 0;
    const hasNext = currentIndex < currentList.length - 1;
    const hasExternalLinks = Boolean(githubHref || officialHref);
    const metaStamp = [item.date, item.readTime].filter(Boolean).join(' · ');

    rootEl.innerHTML = `
      <div class="reader-backdrop" data-reader-close></div>
      <article class="reader-sheet" role="dialog" aria-modal="true" aria-label="${escapeHtml(item.title)}">
        <header class="reader-head">
          <div class="reader-head__main">
            <div class="reader-badges">
              <span class="tag-pill tag-pill--amber">${escapeHtml(item.tag || '官方公告')}</span>
              <span class="tag-pill tag-pill--olive">${escapeHtml(srcLabel)}</span>
              ${item.audienceLabel ? `<span class="tag-pill">${escapeHtml(item.audienceLabel)}</span>` : ''}
              ${metaStamp ? `<span class="reader-date">${escapeHtml(metaStamp)}</span>` : ''}
            </div>
            <h2 class="reader-title">${escapeHtml(item.title)}</h2>
            ${item.enTitle && item.enTitle !== item.title ? `<p class="reader-en">${escapeHtml(item.enTitle)}</p>` : ''}
          </div>
          <button type="button" class="btn btn-sm" data-reader-close aria-label="关闭文章阅读器">✕</button>
        </header>
        <div class="reader-body">
          ${bodyHtml}
        </div>
        <footer class="reader-foot">
          <div class="pill-group">
            <button type="button" class="btn btn-sm" data-reader-step="-1" ${hasPrev ? '' : 'disabled'}>← 上一篇</button>
            <button type="button" class="btn btn-sm" data-reader-step="1" ${hasNext ? '' : 'disabled'}>下一篇 →</button>
          </div>
          ${hasExternalLinks ? `
            <div class="pill-group">
              ${githubHref ? `<a class="btn btn-sm" href="${escapeHtml(githubHref)}" target="_blank" rel="noopener noreferrer">GitHub 原档 (.md) ↗</a>` : ''}
              ${officialHref ? `<a class="btn btn-sm btn-amber" href="${escapeHtml(officialHref)}" target="_blank" rel="noopener noreferrer">官方原文 ↗</a>` : ''}
            </div>
          ` : `<span class="reader-date">第 ${currentIndex + 1} / ${currentList.length} 篇</span>`}
        </footer>
      </article>
    `;

    rootEl.classList.add('is-open');
    rootEl.setAttribute('aria-hidden', 'false');
    const bodyEl = rootEl.querySelector('.reader-body');
    if (bodyEl) bodyEl.scrollTop = 0;
  }

  function open(articleId, newsList = []) {
    if (Array.isArray(newsList) && newsList.length) {
      currentList = newsList;
    }
    const idx = currentList.findIndex((it) => it?.id === articleId);
    if (idx < 0) return false;
    currentIndex = idx;
    renderCurrent();
    return true;
  }

  rootEl.addEventListener('click', (event) => {
    if (event.target.closest('[data-reader-close]')) {
      close();
      return;
    }
    const stepBtn = event.target.closest('[data-reader-step]');
    if (stepBtn && !stepBtn.disabled) {
      const next = currentIndex + Number(stepBtn.dataset.readerStep || 0);
      if (next >= 0 && next < currentList.length) {
        currentIndex = next;
        renderCurrent();
      }
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && currentIndex >= 0) close();
  });

  return { open, close };
}
