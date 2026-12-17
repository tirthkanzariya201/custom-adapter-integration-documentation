/**
 * PROD Jamdesk Sidebar uses exact pathname === href for nav-active.
 * /admob/liftoff is URL-only (hidden from the sidebar), so mark the parent
 * AdMob index link active whenever that page is open. Re-apply after SPA
 * navigations and React re-renders.
 */
(function () {
  var VERSION = (location.pathname.match(/^\/v[0-9]+/) || ['/v4'])[0];
  var INDEX_HREF = '/mediation-adapter-gma-sdk/android/admob/index';
  var LIFTOFF_PATH = '/mediation-adapter-gma-sdk/android/admob/liftoff';
  var ACTIVE = 'text-[var(--color-primary)] nav-active';
  var INACTIVE = 'text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]';
  var scheduled = false;

  function syncVersion() {
    VERSION = (location.pathname.match(/^\/v[0-9]+/) || ['/v4'])[0];
    INDEX_HREF = VERSION + '/mediation-adapter-gma-sdk/android/admob/index';
    LIFTOFF_PATH = VERSION + '/mediation-adapter-gma-sdk/android/admob/liftoff';
  }

  function isLiftoff() {
    syncVersion();
    return location.pathname === LIFTOFF_PATH;
  }

  function setActive(link, on) {
    if (!link) return;
    var next = link.className;
    if (on) {
      next = next.split(INACTIVE).join(ACTIVE);
      if (next.indexOf('nav-active') === -1) {
        next = next.replace(INACTIVE, ACTIVE);
        if (next.indexOf('nav-active') === -1) {
          next = next
            .replace(/text-\[var\(--color-text-tertiary\)\]/g, '')
            .replace(/hover:text-\[var\(--color-text-primary\)\]/g, '')
            .trim() + ' ' + ACTIVE;
        }
      }
    } else if (next.indexOf('nav-active') !== -1) {
      next = next.split(ACTIVE).join(INACTIVE);
      if (next.indexOf('nav-active') !== -1) {
        next = next
          .replace(/\bnav-active\b/g, '')
          .replace(/text-\[var\(--color-primary\)\]/g, '')
          .trim() + ' ' + INACTIVE;
      }
    }
    if (next !== link.className) link.className = next.replace(/\s+/g, ' ').trim();
  }

  function apply() {
    if (!isLiftoff()) return;
    var root = document.querySelector('.sidebar-nav-groups');
    if (!root) return;

    var indexLink = root.querySelector('a[href="' + INDEX_HREF + '"]');
    var liftoffLink = root.querySelector('a[href="' + LIFTOFF_PATH + '"]');
    if (!indexLink) return;

    setActive(liftoffLink, false);
    setActive(indexLink, true);
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(function () {
      scheduled = false;
      apply();
    });
  }

  apply();
  document.addEventListener('click', schedule, true);
  window.addEventListener('popstate', schedule);
  if (typeof MutationObserver !== 'undefined') {
    new MutationObserver(schedule).observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'href'],
    });
  }
})();

