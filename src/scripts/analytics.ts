export const CONSENT_STORAGE_KEY = 'nuar-cookie-consent'

export type ConsentState = {
  necessary: true
  analytics: boolean
  updatedAt: string
}

declare global {
  interface Window {
    dataLayer?: Record<string, unknown>[]
    gtag?: (...args: unknown[]) => void
    __nuarAnalytics?: {
      getConsent: () => ConsentState | null
      setConsent: (analytics: boolean) => void
      openPreferences: () => void
      track: (eventName: string, params?: Record<string, string | number | boolean>) => void
    }
  }
}

function gtmId(): string {
  return (import.meta.env.PUBLIC_GTM_ID as string | undefined)?.trim() || ''
}

function gaMeasurementId(): string {
  return (import.meta.env.PUBLIC_GA_MEASUREMENT_ID as string | undefined)?.trim() || ''
}

function hasAnalyticsConfig(): boolean {
  return Boolean(gtmId() || gaMeasurementId())
}

export function readConsent(): ConsentState | null {
  try {
    const raw = localStorage.getItem(CONSENT_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<ConsentState>
    if (typeof parsed.analytics !== 'boolean') return null
    return {
      necessary: true,
      analytics: parsed.analytics,
      updatedAt: parsed.updatedAt || new Date().toISOString(),
    }
  } catch {
    return null
  }
}

export function writeConsent(analytics: boolean): ConsentState {
  const state: ConsentState = {
    necessary: true,
    analytics,
    updatedAt: new Date().toISOString(),
  }
  localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(state))
  return state
}

function ensureDataLayer() {
  window.dataLayer = window.dataLayer || []
  if (typeof window.gtag !== 'function') {
    window.gtag = function gtag(...args: unknown[]) {
      window.dataLayer?.push(args as unknown as Record<string, unknown>)
    }
  }
}

function loadGtm(): void {
  const id = gtmId()
  if (!id || document.getElementById('nuar-gtm')) return

  ensureDataLayer()
  window.dataLayer?.push({
    'gtm.start': new Date().getTime(),
    event: 'gtm.js',
  })

  const script = document.createElement('script')
  script.id = 'nuar-gtm'
  script.async = true
  script.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(id)}`
  document.head.appendChild(script)

  if (!document.getElementById('nuar-gtm-ns')) {
    const noscript = document.createElement('noscript')
    noscript.id = 'nuar-gtm-ns'
    noscript.innerHTML = `<iframe src="https://www.googletagmanager.com/ns.html?id=${encodeURIComponent(id)}" height="0" width="0" style="display:none;visibility:hidden" title="Google Tag Manager"></iframe>`
    document.body.insertBefore(noscript, document.body.firstChild)
  }
}

function loadGa4Direct(): void {
  const id = gaMeasurementId()
  if (!id || document.getElementById('nuar-ga4')) return

  ensureDataLayer()
  window.gtag?.('js', new Date())
  window.gtag?.('config', id, {
    anonymize_ip: true,
    send_page_view: true,
  })

  const script = document.createElement('script')
  script.id = 'nuar-ga4'
  script.async = true
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`
  document.head.appendChild(script)
}

export function loadGoogleAnalytics(): void {
  if (!hasAnalyticsConfig()) return
  ensureDataLayer()
  window.gtag?.('js', new Date())
  loadGtm()
  // Only load direct GA4 if GTM is not configured (avoid double tracking)
  if (!gtmId()) loadGa4Direct()
}

export function disableGoogleAnalytics(): void {
  ensureDataLayer()
  const gaId = gaMeasurementId()
  if (gaId) {
    ;(window as Window & Record<string, unknown>)[`ga-disable-${gaId}`] = true
  }
  document.getElementById('nuar-gtm')?.remove()
  document.getElementById('nuar-ga4')?.remove()
  document.getElementById('nuar-gtm-ns')?.remove()
}

export function trackEvent(
  eventName: string,
  params: Record<string, string | number | boolean> = {},
): void {
  const consent = readConsent()
  if (!consent?.analytics) return
  if (!hasAnalyticsConfig()) return

  ensureDataLayer()
  window.dataLayer?.push({
    event: eventName,
    ...params,
  })
  window.gtag?.('event', eventName, params)
}

function trackFromClickTarget(target: EventTarget | null) {
  if (!(target instanceof Element)) return
  const el = target.closest<HTMLElement>(
    'a[href], button[data-copy], [data-analytics], [data-contact-form-open]',
  )
  if (!el) return

  if (el.matches('[data-contact-form-open]')) {
    trackEvent('form_start', { form_id: 'contact_google_form' })
    return
  }

  const analytics = el.getAttribute('data-analytics')
  if (analytics === 'download_dossier') {
    const href = el instanceof HTMLAnchorElement ? el.href : el.getAttribute('href') || ''
    trackEvent('download_dossier', { link_url: href })
    return
  }
  if (analytics === 'generate_lead') {
    trackEvent('generate_lead', { method: el.getAttribute('data-analytics-method') || 'manual' })
    return
  }

  if (el instanceof HTMLButtonElement && el.dataset.copy) {
    const value = el.dataset.copy
    if (value.includes('@')) trackEvent('click_email', { method: 'copy' })
    else trackEvent('click_phone', { method: 'copy' })
    return
  }

  if (!(el instanceof HTMLAnchorElement)) return
  const href = el.href || ''
  if (href.startsWith('tel:')) {
    trackEvent('click_phone', { method: 'tel_link' })
    return
  }
  if (href.startsWith('mailto:')) {
    trackEvent('click_email', { method: 'mailto_link' })
    return
  }
  if (/wa\.me|whatsapp\.com|api\.whatsapp/i.test(href)) {
    trackEvent('click_whatsapp', { method: 'link' })
  }
}

export function initAnalyticsInteractions(): void {
  if (document.documentElement.dataset.nuarAnalyticsReady === '1') return
  document.documentElement.dataset.nuarAnalyticsReady = '1'
  document.addEventListener('click', (event) => trackFromClickTarget(event.target), true)
}

export function applyConsent(analytics: boolean): ConsentState {
  const state = writeConsent(analytics)
  if (analytics) {
    loadGoogleAnalytics()
  } else {
    disableGoogleAnalytics()
  }
  return state
}
