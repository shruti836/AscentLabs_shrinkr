const form = document.getElementById('shorten-form');
const urlInput = document.getElementById('url-input');
const customCodeInput = document.getElementById('custom-code');
const expiresInSelect = document.getElementById('expires-in');
const pinInput = document.getElementById('pin-input');
const domainPrefix = document.getElementById('domain-prefix');
const feedbackEl = document.getElementById('feedback');
const latestResultEl = document.getElementById('latest-result');
const latestShortLinkEl = document.getElementById('latest-short-link');
const copyLatestBtn = document.getElementById('copy-latest-btn');
const qrLatestBtn = document.getElementById('qr-latest-btn');
const linksTbody = document.getElementById('links-tbody');
const emptyStateEl = document.getElementById('empty-state');
const tableWrapperEl = document.getElementById('table-wrapper');
const totalLinksEl = document.getElementById('total-links');
const totalClicksEl = document.getElementById('total-clicks');
const searchInput = document.getElementById('search-input');
const searchWrap = document.getElementById('search-wrap');
const scissorLogo = document.getElementById('scissor-logo');

// QR Modal elements
const qrModal = document.getElementById('qr-modal');
const closeQrBtn = document.getElementById('close-qr-btn');
const qrImage = document.getElementById('qr-image');
const qrUrlLabel = document.getElementById('qr-url-label');
const copyQrLinkBtn = document.getElementById('copy-qr-link-btn');
const downloadQrBtn = document.getElementById('download-qr-btn');

const baseOrigin = window.location.origin;
domainPrefix.textContent = `${window.location.host}/`;

let allLinksCache = [];

function triggerSnipAnimation() {
  scissorLogo.classList.remove('snipping');
  void scissorLogo.offsetWidth;
  scissorLogo.classList.add('snipping');
  setTimeout(() => scissorLogo.classList.remove('snipping'), 450);
  launchConfetti();
}

function launchConfetti() {
  const canvas = document.getElementById('confetti-canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  const colors = ['#ec4899', '#db2777', '#7c3aed', '#6d28d9', '#f472b6'];
  const pieces = Array.from({ length: 42 }, () => ({
    x: canvas.width / 2 + (Math.random() - 0.5) * 180,
    y: canvas.height * 0.34,
    vx: (Math.random() - 0.5) * 9,
    vy: Math.random() * -8 - 2,
    size: Math.random() * 7 + 4,
    color: colors[Math.floor(Math.random() * colors.length)],
    rot: Math.random() * 360
  }));

  let frame = 0;
  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    pieces.forEach((p) => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.35;
      p.rot += 6;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate((p.rot * Math.PI) / 180);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
      ctx.restore();
    });
    frame++;
    if (frame < 55) {
      requestAnimationFrame(draw);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }
  requestAnimationFrame(draw);
}

function openQrModal(shortUrl, code = 'link') {
  const qrApiUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&color=4c1d95&data=${encodeURIComponent(shortUrl)}`;
  qrImage.src = qrApiUrl;
  qrUrlLabel.textContent = shortUrl;

  copyQrLinkBtn.onclick = () => copyText(shortUrl, copyQrLinkBtn);

  downloadQrBtn.onclick = async () => {
    const originalText = downloadQrBtn.textContent;
    downloadQrBtn.textContent = 'Saving...';
    try {
      const response = await fetch(qrApiUrl);
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `shrinkr-${code}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
      downloadQrBtn.textContent = 'Downloaded!';
    } catch {
      window.open(qrApiUrl, '_blank', 'noopener,noreferrer');
      downloadQrBtn.textContent = 'Opened PNG';
    }
    setTimeout(() => {
      downloadQrBtn.textContent = originalText;
    }, 1500);
  };

  qrModal.classList.remove('hidden');
}

closeQrBtn.addEventListener('click', () => qrModal.classList.add('hidden'));
qrModal.addEventListener('click', (e) => {
  if (e.target === qrModal) qrModal.classList.add('hidden');
});

function showError(message) {
  feedbackEl.textContent = message;
  feedbackEl.className = 'feedback error';
  latestResultEl.classList.add('hidden');
}

function clearError() {
  feedbackEl.className = 'feedback hidden';
  feedbackEl.textContent = '';
}

async function copyText(text, buttonEl) {
  try {
    await navigator.clipboard.writeText(text);
    const original = buttonEl.textContent;
    buttonEl.textContent = 'Copied!';
    setTimeout(() => {
      buttonEl.textContent = original;
    }, 1500);
  } catch {
    showError('Could not copy automatically. Please copy the link manually.');
  }
}

function formatRelativeTime(isoString) {
  if (!isoString) return 'Not clicked yet';
  const diffSec = Math.max(1, Math.floor((Date.now() - new Date(isoString).getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(isoString).toLocaleDateString();
}

function formatExpiryBadge(expiresAt) {
  if (!expiresAt) return null;
  const remainingMs = new Date(expiresAt).getTime() - Date.now();
  if (remainingMs <= 0) {
    return { text: 'Expired', className: 'mini-pill pill-expired' };
  }
  const mins = Math.ceil(remainingMs / 60000);
  if (mins < 60) return { text: `Expires in ${mins}m`, className: 'mini-pill pill-timer' };
  const hrs = Math.ceil(mins / 60);
  if (hrs <= 48) return { text: `Expires in ${hrs}h`, className: 'mini-pill pill-timer' };
  const days = Math.ceil(hrs / 24);
  return { text: `Expires in ${days}d`, className: 'mini-pill pill-timer' };
}

function renderLinks(links) {
  totalLinksEl.textContent = allLinksCache.length;
  const clicksSum = allLinksCache.reduce((sum, item) => sum + (item.clicks || 0), 0);
  totalClicksEl.textContent = clicksSum;

  searchWrap.classList.toggle('hidden', allLinksCache.length === 0);

  if (allLinksCache.length === 0) {
    emptyStateEl.textContent = 'No links yet. Paste any long URL above to snip it into a short link.';
    emptyStateEl.classList.remove('hidden');
    tableWrapperEl.classList.add('hidden');
    linksTbody.innerHTML = '';
    return;
  }

  if (links.length === 0) {
    emptyStateEl.textContent = 'No matching links found for your search filter.';
    emptyStateEl.classList.remove('hidden');
    tableWrapperEl.classList.add('hidden');
    linksTbody.innerHTML = '';
    return;
  }

  emptyStateEl.classList.add('hidden');
  tableWrapperEl.classList.remove('hidden');
  linksTbody.innerHTML = '';

  links.forEach((link) => {
    const shortUrl = `${baseOrigin}/${link.code}`;
    const tr = document.createElement('tr');

    // Short Link + Security/Expiry Badges
    const shortTd = document.createElement('td');
    shortTd.className = 'short-url-cell';
    const shortAnchor = document.createElement('a');
    shortAnchor.href = shortUrl;
    shortAnchor.target = '_blank';
    shortAnchor.rel = 'noopener noreferrer';
    shortAnchor.textContent = `/${link.code}`;
    shortAnchor.addEventListener('click', () => {
      setTimeout(loadLinks, 650);
    });
    shortTd.appendChild(shortAnchor);

    const tagRow = document.createElement('div');
    tagRow.className = 'tag-row';
    if (link.is_protected) {
      const lockSpan = document.createElement('span');
      lockSpan.className = 'mini-pill pill-lock';
      lockSpan.textContent = 'PIN Locked';
      tagRow.appendChild(lockSpan);
    }
    const expiryInfo = formatExpiryBadge(link.expires_at);
    if (expiryInfo) {
      const expSpan = document.createElement('span');
      expSpan.className = expiryInfo.className;
      expSpan.textContent = expiryInfo.text;
      tagRow.appendChild(expSpan);
    }
    if (tagRow.childNodes.length > 0) {
      shortTd.appendChild(tagRow);
    }

    // Original URL
    const origTd = document.createElement('td');
    origTd.className = 'orig-url-cell';
    const origDiv = document.createElement('div');
    origDiv.className = 'orig-text';
    origDiv.title = link.original_url;
    origDiv.textContent = link.original_url;
    origTd.appendChild(origDiv);

    // Clicks + Last Clicked + Referrer
    const clicksTd = document.createElement('td');
    const activityWrap = document.createElement('div');
    activityWrap.className = 'activity-cell';

    const badge = document.createElement('span');
    badge.className = 'clicks-badge';
    badge.textContent = `${link.clicks} ${link.clicks === 1 ? 'click' : 'clicks'}`;
    activityWrap.appendChild(badge);

    const metaSub = document.createElement('span');
    metaSub.className = 'meta-sub';
    metaSub.textContent = link.last_clicked_at
      ? `${formatRelativeTime(link.last_clicked_at)} · ${link.last_referrer || 'Direct'}`
      : 'No visits yet';
    activityWrap.appendChild(metaSub);
    clicksTd.appendChild(activityWrap);

    // Actions
    const actionsTd = document.createElement('td');
    actionsTd.className = 'actions-cell';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn-secondary';
    copyBtn.textContent = 'Copy';
    copyBtn.addEventListener('click', () => copyText(shortUrl, copyBtn));

    const qrBtn = document.createElement('button');
    qrBtn.type = 'button';
    qrBtn.className = 'btn-qr';
    qrBtn.textContent = 'QR';
    qrBtn.addEventListener('click', () => openQrModal(shortUrl, link.code));

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'btn-danger';
    deleteBtn.textContent = 'Delete';
    deleteBtn.addEventListener('click', async () => {
      await fetch(`/api/links/${link.id}`, { method: 'DELETE' });
      loadLinks();
    });

    actionsTd.append(copyBtn, qrBtn, deleteBtn);
    tr.append(shortTd, origTd, clicksTd, actionsTd);
    linksTbody.appendChild(tr);
  });
}

function applySearchFilter() {
  const query = searchInput.value.trim().toLowerCase();
  if (!query) {
    renderLinks(allLinksCache);
    return;
  }
  const filtered = allLinksCache.filter(
    (item) =>
      item.code.toLowerCase().includes(query) ||
      item.original_url.toLowerCase().includes(query) ||
      (item.last_referrer && item.last_referrer.toLowerCase().includes(query))
  );
  renderLinks(filtered);
}

searchInput.addEventListener('input', applySearchFilter);

async function loadLinks() {
  try {
    const res = await fetch('/api/links');
    if (!res.ok) return;
    allLinksCache = await res.json();
    applySearchFilter();
  } catch (err) {
    console.error('Failed to load links:', err);
  }
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearError();

  const url = urlInput.value.trim();
  const customCode = customCodeInput.value.trim();
  const expiresIn = expiresInSelect.value;
  const pin = pinInput.value.trim();

  try {
    const res = await fetch('/api/links', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, customCode, expiresIn, pin })
    });

    const data = await res.json();
    if (!res.ok) {
      showError(data.error || 'Something went wrong.');
      return;
    }

    const shortUrl = `${baseOrigin}/${data.code}`;
    latestShortLinkEl.href = shortUrl;
    latestShortLinkEl.textContent = shortUrl;
    latestResultEl.classList.remove('hidden');

    copyLatestBtn.onclick = () => copyText(shortUrl, copyLatestBtn);
    qrLatestBtn.onclick = () => openQrModal(shortUrl, data.code);

    triggerSnipAnimation();

    urlInput.value = '';
    customCodeInput.value = '';
    expiresInSelect.value = 'never';
    pinInput.value = '';
    loadLinks();
  } catch {
    showError('Network error. Make sure the backend server is running.');
  }
});

window.addEventListener('focus', loadLinks);

loadLinks();