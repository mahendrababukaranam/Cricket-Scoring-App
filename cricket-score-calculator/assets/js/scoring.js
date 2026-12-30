(function () {
  'use strict';

  const app = document.getElementById('scoringApp');
  if (!app) return;

  const saveUrl = app.dataset.saveUrl;
  const undoUrl = app.dataset.undoUrl;
  const updateUrl = app.dataset.updateUrl;
  const csrf = app.dataset.csrf;
  const matchId = app.dataset.matchId;
  const inningsId = app.dataset.inningsId;
  const strikerId = app.dataset.strikerId;
  const nonStrikerId = app.dataset.nonStrikerId;
  const bowlerId = app.dataset.bowlerId;
  const isFreeHit = app.dataset.isFreeHit === '1';

  const errorBox = document.getElementById('scoringError');
  let busy = false;

  function showError(msg) {
    if (!errorBox) return;
    errorBox.textContent = msg;
    errorBox.classList.remove('d-none');
    errorBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function makeEventId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return 'evt-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  async function postAction(url, fields) {
    if (busy) return;
    busy = true;
    const body = new URLSearchParams({
      csrf_token: csrf,
      match_id: matchId,
      innings_id: inningsId,
      ...fields,
    });

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          Accept: 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: body.toString(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        showError(data.error || 'Action failed. Please try again.');
        busy = false;
        return;
      }
      // Reload page so PHP renders the authoritative MySQL-backed scorecard & state
      window.location.reload();
    } catch (err) {
      showError('Network error while saving. Please check your connection and try again.');
      busy = false;
    }
  }

  function sendBall(extraFields) {
    postAction(saveUrl, {
      client_event_id: makeEventId(),
      striker_id: strikerId,
      non_striker_id: nonStrikerId,
      bowler_id: bowlerId,
      bat_runs: '0',
      extra_type: 'none',
      extra_runs: '0',
      ...extraFields,
    });
  }

  // Normal runs (0–6)
  document.querySelectorAll('[data-normal-runs]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const runs = btn.dataset.normalRuns;
      sendBall({
        extra_type: 'none',
        bat_runs: runs,
        is_boundary: runs === '4' || runs === '6' ? '1' : '0',
      });
    });
  });

  // Quick extras (Wide, Bye, Leg Bye, Penalty)
  document.querySelectorAll('[data-extra-send]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sendBall({
        extra_type: btn.dataset.extraSend,
        extra_runs: btn.dataset.extraRuns || '0',
        is_boundary: btn.dataset.boundary === '1' ? '1' : '0',
      });
    });
  });

  // Wide custom
  const wideCustomBtn = document.getElementById('wideCustomBtn');
  if (wideCustomBtn) {
    wideCustomBtn.addEventListener('click', () => {
      const val = Math.max(0, parseInt(document.getElementById('wideCustomRuns').value, 10) || 0);
      sendBall({ extra_type: 'wide', extra_runs: String(val), is_boundary: '0' });
    });
  }

  // No-Ball quick buttons
  document.querySelectorAll('[data-nb-bat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bat = btn.dataset.nbBat || '0';
      sendBall({
        extra_type: 'no_ball',
        bat_runs: bat,
        extra_runs: btn.dataset.nbExtra || '0',
        no_ball_sub_type: btn.dataset.nbSub || 'none',
        is_boundary: bat === '4' || bat === '6' ? '1' : '0',
      });
    });
  });

  // No-Ball custom
  const nbCustomBtn = document.getElementById('nbCustomBtn');
  if (nbCustomBtn) {
    nbCustomBtn.addEventListener('click', () => {
      const sub = document.getElementById('nbSubType').value;
      const runs = Math.max(0, parseInt(document.getElementById('nbCustomRuns').value, 10) || 0);
      sendBall({
        extra_type: 'no_ball',
        bat_runs: sub === 'bat' ? String(runs) : '0',
        extra_runs: sub === 'bat' ? '0' : String(runs),
        no_ball_sub_type: sub,
        is_boundary: runs === 4 || runs === 6 ? '1' : '0',
      });
    });
  }

  // Custom Bye / Leg Bye / Penalty
  document.querySelectorAll('.custom-extra-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const type = btn.dataset.type;
      const input = document.querySelector('.custom-extra-input[data-type="' + type + '"]');
      const runs = Math.max(1, parseInt(input ? input.value : '1', 10) || 1);
      sendBall({ extra_type: type, extra_runs: String(runs) });
    });
  });

  // Wicket modal dynamic filtering for Free Hit / Wide / No-Ball
  const wicketExtraType = document.getElementById('wicketExtraType');
  const wicketTypeSelect = document.getElementById('wicketTypeSelect');
  const allowedRules = {
    bowled: { fh: false, wide: false, nb: false },
    caught: { fh: false, wide: false, nb: false },
    lbw: { fh: false, wide: false, nb: false },
    run_out: { fh: true, wide: true, nb: true },
    stumped: { fh: false, wide: true, nb: false },
    hit_wicket: { fh: false, wide: true, nb: false },
    retired_out: { fh: false, wide: true, nb: true },
    retired_hurt: { fh: false, wide: true, nb: true },
    timed_out: { fh: false, wide: true, nb: true },
    obstructing_the_field: { fh: true, wide: true, nb: true },
    hit_ball_twice: { fh: true, wide: true, nb: true },
    handled_the_ball: { fh: true, wide: true, nb: true },
  };

  function syncWicketOptions() {
    if (!wicketExtraType || !wicketTypeSelect) return;
    const ex = wicketExtraType.value;
    Array.from(wicketTypeSelect.options).forEach((opt) => {
      const r = allowedRules[opt.value];
      if (!r) return;
      const ok = (!isFreeHit || r.fh) && (ex !== 'wide' || r.wide) && (ex !== 'no_ball' || r.nb);
      opt.disabled = !ok;
    });
    const selected = wicketTypeSelect.options[wicketTypeSelect.selectedIndex];
    if (selected && selected.disabled) {
      wicketTypeSelect.value = 'run_out';
    }
  }
  if (wicketExtraType) {
    wicketExtraType.addEventListener('change', syncWicketOptions);
    syncWicketOptions();
  }

  // Wicket submit
  const wicketForm = document.getElementById('wicketForm');
  if (wicketForm) {
    wicketForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(wicketForm);
      const ex = String(fd.get('extra_type') || 'none');
      const runs = String(Math.max(0, parseInt(String(fd.get('runs_on_ball') || '0'), 10) || 0));
      sendBall({
        extra_type: ex,
        bat_runs: ex === 'none' || ex === 'no_ball' ? runs : '0',
        extra_runs: ex === 'wide' || ex === 'bye' || ex === 'leg_bye' ? runs : '0',
        wicket_type: String(fd.get('wicket_type') || ''),
        dismissed_batter_id: String(fd.get('dismissed_batter_id') || strikerId),
        fielder_id: String(fd.get('fielder_id') || ''),
        new_batter_id: String(fd.get('new_batter_id') || ''),
        batters_crossed: fd.get('batters_crossed') ? '1' : '0',
      });
    });
  }

  // Undo last ball
  const undoBtn = document.getElementById('undoBallBtn');
  if (undoBtn) {
    undoBtn.addEventListener('click', () => {
      if (confirm('Undo the previous delivery?')) {
        postAction(undoUrl, {});
      }
    });
  }

  // Edit previous delivery modal trigger
  const editModalEl = document.getElementById('editDeliveryModal');
  if (editModalEl && window.bootstrap) {
    const editModal = new window.bootstrap.Modal(editModalEl);
    document.querySelectorAll('[data-edit-id]').forEach((chip) => {
      chip.addEventListener('click', () => {
        document.getElementById('editDeliveryId').value = chip.dataset.editId || '';
        document.getElementById('editDeliveryBadge').textContent = '(' + (chip.dataset.editLabel || '') + ')';
        document.getElementById('editExtraType').value = chip.dataset.editType || 'none';
        document.getElementById('editBatRuns').value = chip.dataset.editBat || '0';
        document.getElementById('editExtraRuns').value = chip.dataset.editExtra || '0';
        editModal.show();
      });
    });

    const editForm = document.getElementById('editDeliveryForm');
    if (editForm) {
      editForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(editForm);
        postAction(updateUrl, {
          delivery_id: String(fd.get('delivery_id') || ''),
          extra_type: String(fd.get('extra_type') || 'none'),
          bat_runs: String(fd.get('bat_runs') || '0'),
          extra_runs: String(fd.get('extra_runs') || '0'),
        });
      });
    }
  }
})();
