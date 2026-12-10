/* ==========================================================================
   P36 Draft Mock Interactive Preview Controller (DS-02, DS-04)
   CSP-safe: external script only, no inline handlers, no element.style writes.
   ========================================================================== */
(function () {
  'use strict';

  var STORAGE_THEME_KEY = 'p36_mock_theme';
  var root = document.documentElement;
  var liveRegion = document.getElementById('mock-live-region');

  function announce(message) {
    if (liveRegion) {
      liveRegion.textContent = message;
    }
  }

  /* ------------------------------------------------------------------------
     1. Theme toggle: system | light | dark
     ------------------------------------------------------------------------ */
  var themeButtons = Array.prototype.slice.call(
    document.querySelectorAll('[data-theme-toggle]')
  );

  function getResolvedTheme() {
    var explicit = root.getAttribute('data-theme');
    if (explicit === 'dark' || explicit === 'light') {
      return explicit;
    }
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    return 'light';
  }

  function applyTheme(mode, shouldAnnounce) {
    if (mode === 'light' || mode === 'dark') {
      root.setAttribute('data-theme', mode);
      try {
        window.localStorage.setItem(STORAGE_THEME_KEY, mode);
      } catch (_err) {
        // Ignore storage errors on restricted file:// contexts.
      }
    } else {
      root.removeAttribute('data-theme');
      try {
        window.localStorage.removeItem(STORAGE_THEME_KEY);
      } catch (_err) {
        // Ignore storage errors on restricted file:// contexts.
      }
    }

    var active = getResolvedTheme();
    themeButtons.forEach(function (btn) {
      var target = btn.getAttribute('data-theme-toggle');
      if (target === 'cycle') {
        var nextLabel = active === 'dark' ? 'Comută pe temă luminoasă' : 'Comută pe temă întunecată';
        btn.setAttribute('aria-pressed', active === 'dark' ? 'true' : 'false');
        btn.setAttribute('aria-label', nextLabel);
        btn.textContent = active === 'dark' ? 'Temă: Întunecat' : 'Temă: Luminos';
      } else {
        var isSelected = (mode || 'system') === target;
        btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
      }
    });

    if (shouldAnnounce) {
      announce(active === 'dark' ? 'Temă întunecată activată.' : 'Temă luminoasă activată.');
    }
  }

  var initialTheme = null;
  try {
    initialTheme = window.localStorage.getItem(STORAGE_THEME_KEY);
  } catch (_err) {
    initialTheme = null;
  }
  applyTheme(initialTheme, false);

  themeButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var target = btn.getAttribute('data-theme-toggle');
      if (target === 'cycle') {
        var next = getResolvedTheme() === 'dark' ? 'light' : 'dark';
        applyTheme(next, true);
      } else {
        applyTheme(target === 'system' ? null : target, true);
      }
    });
  });

  /* ------------------------------------------------------------------------
     2. Preview state switcher: success | loading | empty | error | long
     ------------------------------------------------------------------------ */
  var stateButtons = Array.prototype.slice.call(
    document.querySelectorAll('[data-state-btn]')
  );
  var statePanels = Array.prototype.slice.call(
    document.querySelectorAll('[data-state-panel]')
  );

  function setPreviewState(stateName, shouldAnnounce) {
    statePanels.forEach(function (panel) {
      var match = panel.getAttribute('data-state-panel') === stateName;
      panel.hidden = !match;
    });

    stateButtons.forEach(function (btn) {
      var isCurrent = btn.getAttribute('data-state-btn') === stateName;
      btn.setAttribute('aria-pressed', isCurrent ? 'true' : 'false');
    });

    if (shouldAnnounce) {
      announce('Stare previzualizare schimbată la: ' + stateName + '.');
    }
  }

  stateButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      setPreviewState(btn.getAttribute('data-state-btn'), true);
    });
  });

  // Allow in-panel retry / reset buttons to return to the populated success view
  Array.prototype.slice.call(document.querySelectorAll('[data-reset-success]')).forEach(function (btn) {
    btn.addEventListener('click', function () {
      setPreviewState('success', true);
    });
  });

  setPreviewState('success', false);

  /* ------------------------------------------------------------------------
     3. DS-02 Interactive map pin selection & station filter chips
     ------------------------------------------------------------------------ */
  var mapPins = Array.prototype.slice.call(document.querySelectorAll('[data-station-pin]'));
  var stationRows = Array.prototype.slice.call(document.querySelectorAll('[data-station-row]'));
  var detailTitle = document.getElementById('selected-station-name');
  var detailRiver = document.getElementById('selected-station-river');
  var detailLevel = document.getElementById('selected-station-level');
  var detailStatus = document.getElementById('selected-station-status');
  var detailCa = document.getElementById('selected-station-ca');
  var detailCi = document.getElementById('selected-station-ci');
  var detailCp = document.getElementById('selected-station-cp');
  var detailTrend = document.getElementById('selected-station-trend');
  var detailUpdated = document.getElementById('selected-station-updated');

  var STATUS_CLASS_PREFIX = 'status-badge--';

  function selectStation(pin) {
    var id = pin.getAttribute('data-station-pin');
    mapPins.forEach(function (other) {
      other.setAttribute('aria-pressed', other === pin ? 'true' : 'false');
    });

    stationRows.forEach(function (row) {
      row.classList.toggle('is-selected', row.getAttribute('data-station-row') === id);
    });

    if (detailTitle) detailTitle.textContent = pin.getAttribute('data-name') || '';
    if (detailRiver) detailRiver.textContent = pin.getAttribute('data-river') || '';
    if (detailLevel) detailLevel.textContent = pin.getAttribute('data-level') || '';
    if (detailCa) detailCa.textContent = pin.getAttribute('data-ca') || '';
    if (detailCi) detailCi.textContent = pin.getAttribute('data-ci') || '';
    if (detailCp) detailCp.textContent = pin.getAttribute('data-cp') || '';
    if (detailTrend) detailTrend.textContent = pin.getAttribute('data-trend') || '';
    if (detailUpdated) detailUpdated.textContent = pin.getAttribute('data-updated') || '';

    if (detailStatus) {
      var statusKey = pin.getAttribute('data-status') || 'normal';
      detailStatus.className = 'status-badge ' + STATUS_CLASS_PREFIX + statusKey;
      detailStatus.textContent = pin.getAttribute('data-status-label') || '';
    }

    announce('Stație selectată: ' + (pin.getAttribute('data-name') || id) + '.');
  }

  mapPins.forEach(function (pin) {
    pin.addEventListener('click', function () {
      selectStation(pin);
    });
  });

  var filterChips = Array.prototype.slice.call(document.querySelectorAll('[data-filter-status]'));
  var filterableItems = Array.prototype.slice.call(document.querySelectorAll('[data-item-status]'));

  filterChips.forEach(function (chip) {
    chip.addEventListener('click', function () {
      var filter = chip.getAttribute('data-filter-status');
      filterChips.forEach(function (c) {
        c.setAttribute('aria-pressed', c === chip ? 'true' : 'false');
      });
      filterableItems.forEach(function (item) {
        var st = item.getAttribute('data-item-status');
        var show =
          filter === 'all' ||
          (filter === 'alert' && (st === 'atentie' || st === 'inundatie' || st === 'pericol')) ||
          filter === st;
        item.hidden = !show;
      });
      announce('Filtru stații aplicat: ' + chip.textContent.trim() + '.');
    });
  });
})();
