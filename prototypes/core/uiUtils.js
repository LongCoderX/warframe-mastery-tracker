const HTML_ENTITIES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => HTML_ENTITIES[character]);
}

export function safeUrl(value) {
  const raw = String(value ?? '').trim();
  if (!raw || /[\u0000-\u001f\u007f\\]/.test(raw) || raw.startsWith('//')) return '';
  if (/^https?:\/\//i.test(raw)) {
    try {
      const parsed = new URL(raw);
      return ['http:', 'https:'].includes(parsed.protocol) ? raw : '';
    } catch {
      return '';
    }
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return '';
  return raw;
}

export function formatCountdown(seconds) {
  const value = Number(seconds);
  if (!Number.isFinite(value)) return '--:--:--';
  let remaining = Math.max(0, Math.floor(value));
  const days = Math.floor(remaining / 86400);
  remaining %= 86400;
  const hours = Math.floor(remaining / 3600);
  remaining %= 3600;
  const minutes = Math.floor(remaining / 60);
  const secs = remaining % 60;
  const clock = [hours, minutes, secs].map((part) => String(part).padStart(2, '0')).join(':');
  return days ? `${days}天 ${clock}` : clock;
}

export function formatNumber(value, maximumFractionDigits = 0) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  return new Intl.NumberFormat('zh-CN', { maximumFractionDigits }).format(number);
}

export function debounce(callback, wait = 200) {
  let timer;
  return function debounced(...args) {
    clearTimeout(timer);
    timer = setTimeout(() => callback.apply(this, args), Math.max(0, Number(wait) || 0));
  };
}

export function clsx(...values) {
  const classes = [];
  const append = (value) => {
    if (!value) return;
    if (Array.isArray(value)) value.forEach(append);
    else if (typeof value === 'object') {
      Object.entries(value).forEach(([key, enabled]) => enabled && classes.push(key));
    } else {
      classes.push(String(value));
    }
  };
  values.forEach(append);
  return classes.join(' ');
}

export const uiUtils = {
  escapeHtml,
  safeUrl,
  formatCountdown,
  formatNumber,
  debounce,
  clsx,
};
