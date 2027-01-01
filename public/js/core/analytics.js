import { RUNTIME_CONFIG } from '../config/runtime.config.js';

/**
 * Optional Google Analytics (gtag.js) loader replacing the original Firebase measurementId.
 */
export function initAnalytics() {
  const measurementId = String(RUNTIME_CONFIG.GA_MEASUREMENT_ID || '').trim();
  if (!measurementId) return false;

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  document.head.appendChild(script);

  window.dataLayer = window.dataLayer || [];
  function gtag() {
    window.dataLayer.push(arguments);
  }
  window.gtag = gtag;
  gtag('js', new Date());
  gtag('config', measurementId);
  return true;
}
