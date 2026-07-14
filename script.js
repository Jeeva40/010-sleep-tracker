/* ==========================================================================
   Sleep Tracker — script.js
   Vanilla JS: form handling, localStorage persistence, history rendering,
   summary stats, and a Canvas bar chart. No frameworks/dependencies.
   ========================================================================== */

'use strict';

const STORAGE_KEY = 'sleepEntries';

const QUALITY_EMOJI = { 1: '😣', 2: '😕', 3: '😐', 4: '🙂', 5: '😄' };
const QUALITY_LABELS = { 1: 'Poor', 2: 'Fair', 3: 'Okay', 4: 'Good', 5: 'Excellent' };

// In-memory copy of entries, kept in sync with localStorage.
let entries = [];
let statusTimeoutId = null;
let resizeTimeoutId = null;

/* --------------------------------------------------------------------
   Persistence
   -------------------------------------------------------------------- */

/** Load entries from localStorage. Falls back to an empty list if storage
 *  is unavailable or contains invalid data. */
function loadEntries() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn('Sleep Tracker: could not read from localStorage.', err);
    return [];
  }
}

/** Persist the current entries array. Returns false (without throwing)
 *  if storage is unavailable, e.g. private browsing or quota exceeded. */
function saveEntries(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    return true;
  } catch (err) {
    console.warn('Sleep Tracker: could not write to localStorage.', err);
    return false;
  }
}

/** Save the in-memory entries and refresh every dependent view. */
function persistAndRender() {
  const stored = saveEntries(entries);
  if (!stored) {
    showFormStatus('Saved for this session, but your browser storage is unavailable so it won’t persist.', 'error');
  }
  renderHistory(entries);
  updateStats(entries);
  drawChart(entries);
}

/* --------------------------------------------------------------------
   Date / time helpers
   -------------------------------------------------------------------- */

/** Parse a "YYYY-MM-DD" string as a local-time Date (avoids the UTC
 *  shift that `new Date("YYYY-MM-DD")` introduces). */
function parseLocalDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function toDateString(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateDisplay(dateStr) {
  return parseLocalDate(dateStr).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatTimeDisplay(timeStr) {
  const [h, m] = timeStr.split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

function formatDuration(hours) {
  const totalMinutes = Math.round(hours * 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${h}h ${m}m`;
}

/** Duration in hours between bedtime and wake time on the given date.
 *  If wake time is not after bedtime, it's assumed to fall on the next
 *  calendar day (the normal overnight case). */
function calculateDurationHours(dateStr, bedtime, wakeTime) {
  const bedDateTime = new Date(`${dateStr}T${bedtime}`);
  const wakeDateTime = new Date(`${dateStr}T${wakeTime}`);
  if (wakeDateTime <= bedDateTime) {
    wakeDateTime.setDate(wakeDateTime.getDate() + 1);
  }
  return (wakeDateTime - bedDateTime) / (1000 * 60 * 60);
}

/** Sortable timestamp representing the moment an entry's sleep began. */
function getSortKey(entry) {
  return new Date(`${entry.date}T${entry.bedtime}`).getTime();
}

function getSortedEntries(list, direction = 'desc') {
  const sorted = [...list].sort((a, b) => getSortKey(a) - getSortKey(b));
  return direction === 'desc' ? sorted.reverse() : sorted;
}

/* --------------------------------------------------------------------
   Form status message (accessible, auto-dismissing)
   -------------------------------------------------------------------- */

function ensureStatusElement() {
  let el = document.getElementById('form-status');
  if (!el) {
    el = document.createElement('p');
    el.id = 'form-status';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.style.marginTop = '0.25rem';
    el.style.fontSize = '0.9rem';
    el.style.minHeight = '1.2em';
    document.getElementById('sleep-form').appendChild(el);
  }
  return el;
}

function showFormStatus(message, type = 'success') {
  const el = ensureStatusElement();
  el.textContent = message;
  el.style.color = type === 'error' ? 'var(--color-danger)' : 'var(--color-success)';
  clearTimeout(statusTimeoutId);
  statusTimeoutId = setTimeout(() => {
    el.textContent = '';
  }, 4000);
}

/* --------------------------------------------------------------------
   Quality selector
   -------------------------------------------------------------------- */

function bindQualitySelector() {
  const buttons = Array.from(document.querySelectorAll('.quality-btn'));
  const qualityInput = document.getElementById('sleep-quality');
  const selector = document.querySelector('.quality-selector');

  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      buttons.forEach((b) => b.setAttribute('aria-checked', 'false'));
      btn.setAttribute('aria-checked', 'true');
      qualityInput.value = btn.dataset.quality;
    });
  });

  // Basic roving arrow-key support for the radiogroup pattern.
  selector.addEventListener('keydown', (e) => {
    if (!['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    const currentIndex = buttons.indexOf(document.activeElement);
    if (currentIndex === -1) return;
    e.preventDefault();
    const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
    const nextIndex = (currentIndex + delta + buttons.length) % buttons.length;
    buttons[nextIndex].focus();
    buttons[nextIndex].click();
  });
}

function resetQualitySelector() {
  document.querySelectorAll('.quality-btn').forEach((b) => b.setAttribute('aria-checked', 'false'));
  document.getElementById('sleep-quality').value = '';
}

/* --------------------------------------------------------------------
   Form handling
   -------------------------------------------------------------------- */

function setDefaultDate() {
  document.getElementById('sleep-date').value = toDateString(new Date());
}

function getFormValues() {
  return {
    date: document.getElementById('sleep-date').value,
    bedtime: document.getElementById('bedtime').value,
    wakeTime: document.getElementById('wake-time').value,
    quality: document.getElementById('sleep-quality').value,
    notes: document.getElementById('sleep-notes').value.trim(),
  };
}

function validateEntry({ date, bedtime, wakeTime, quality }) {
  const errors = [];
  if (!date) errors.push('Please choose a date.');
  if (!bedtime) errors.push('Please enter a bedtime.');
  if (!wakeTime) errors.push('Please enter a wake time.');
  if (!quality) errors.push('Please select a sleep quality rating.');
  if (bedtime && wakeTime && bedtime === wakeTime) {
    errors.push('Wake time must be different from bedtime.');
  }
  return errors;
}

function resetForm() {
  document.getElementById('sleep-form').reset();
  resetQualitySelector();
  setDefaultDate();
}

function handleFormSubmit(e) {
  e.preventDefault();

  const values = getFormValues();
  const errors = validateEntry(values);
  if (errors.length > 0) {
    showFormStatus(errors.join(' '), 'error');
    return;
  }

  const durationHours = calculateDurationHours(values.date, values.bedtime, values.wakeTime);
  if (durationHours <= 0 || durationHours > 24) {
    showFormStatus('That bedtime/wake time combination doesn’t add up to a valid duration.', 'error');
    return;
  }

  const entry = {
    id: generateId(),
    date: values.date,
    bedtime: values.bedtime,
    wakeTime: values.wakeTime,
    quality: Number(values.quality),
    notes: values.notes,
    durationHours,
  };

  entries.push(entry);
  persistAndRender();
  resetForm();
  showFormStatus('Sleep entry saved.', 'success');
}

function generateId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/* --------------------------------------------------------------------
   History rendering
   -------------------------------------------------------------------- */

function createEntryRow(entry) {
  const tr = document.createElement('tr');
  tr.className = 'entry-item';
  tr.dataset.id = entry.id;
  if (entry.notes) tr.title = entry.notes;

  const dateTd = document.createElement('td');
  dateTd.textContent = formatDateDisplay(entry.date);

  const bedTd = document.createElement('td');
  bedTd.textContent = formatTimeDisplay(entry.bedtime);

  const wakeTd = document.createElement('td');
  wakeTd.textContent = formatTimeDisplay(entry.wakeTime);

  const durationTd = document.createElement('td');
  durationTd.textContent = formatDuration(entry.durationHours);

  const qualityTd = document.createElement('td');
  const qualitySpan = document.createElement('span');
  qualitySpan.className = 'entry-quality';
  qualitySpan.textContent = QUALITY_EMOJI[entry.quality] || '—';
  qualitySpan.setAttribute('aria-label', `Quality: ${QUALITY_LABELS[entry.quality] || 'Not rated'}`);
  qualityTd.appendChild(qualitySpan);

  const actionsTd = document.createElement('td');
  const deleteBtn = document.createElement('button');
  deleteBtn.type = 'button';
  deleteBtn.className = 'delete-btn';
  deleteBtn.dataset.id = entry.id;
  deleteBtn.setAttribute('aria-label', `Delete entry for ${formatDateDisplay(entry.date)}`);
  deleteBtn.textContent = '✕';
  actionsTd.appendChild(deleteBtn);

  tr.append(dateTd, bedTd, wakeTd, durationTd, qualityTd, actionsTd);
  return tr;
}

/** Show the history table when entries exist, otherwise the empty state.
 *  Set explicitly (rather than relying solely on CSS :empty/:has) so
 *  behavior doesn't depend on selector support. */
function updateEmptyState(list) {
  const table = document.getElementById('history-table');
  const emptyState = document.getElementById('history-empty-state');
  const hasEntries = list.length > 0;
  table.style.display = hasEntries ? '' : 'none';
  emptyState.style.display = hasEntries ? 'none' : '';
}

function renderHistory(list) {
  const historyList = document.getElementById('history-list');
  historyList.innerHTML = '';
  getSortedEntries(list, 'desc').forEach((entry) => {
    historyList.appendChild(createEntryRow(entry));
  });
  updateEmptyState(list);
}

function bindHistoryDelegation() {
  document.getElementById('history-list').addEventListener('click', (e) => {
    const btn = e.target.closest('.delete-btn');
    if (!btn) return;
    deleteEntry(btn.dataset.id);
  });
}

function deleteEntry(id) {
  entries = entries.filter((entry) => entry.id !== id);
  persistAndRender();
}

/* --------------------------------------------------------------------
   Summary stats
   -------------------------------------------------------------------- */

function computeAverageDuration(list) {
  if (list.length === 0) return null;
  const recent = getSortedEntries(list, 'desc').slice(0, 7);
  const total = recent.reduce((sum, entry) => sum + entry.durationHours, 0);
  return total / recent.length;
}

/** Consecutive logged days ending today or yesterday. A gap of a day
 *  (i.e. neither today nor yesterday logged) resets the streak to 0. */
function computeStreak(list) {
  if (list.length === 0) return 0;

  const loggedDates = new Set(list.map((entry) => entry.date));
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const cursor = new Date(today);
  if (!loggedDates.has(toDateString(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!loggedDates.has(toDateString(cursor))) {
      return 0;
    }
  }

  let streak = 0;
  while (loggedDates.has(toDateString(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function getLastNightDuration(list) {
  if (list.length === 0) return null;
  return getSortedEntries(list, 'desc')[0].durationHours;
}

function updateStats(list) {
  const avg = computeAverageDuration(list);
  document.getElementById('avg-duration').textContent = avg === null ? '--' : formatDuration(avg);

  const streak = computeStreak(list);
  document.getElementById('current-streak').textContent =
    list.length === 0 ? '--' : `${streak} ${streak === 1 ? 'day' : 'days'}`;

  const lastNight = getLastNightDuration(list);
  document.getElementById('last-night-duration').textContent =
    lastNight === null ? '--' : formatDuration(lastNight);
}

/* --------------------------------------------------------------------
   Chart (Canvas API, no libraries)
   -------------------------------------------------------------------- */

function drawRoundedRectPath(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, Math.max(height, 0) / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.arcTo(x + width, y, x + width, y + r, r);
  ctx.lineTo(x + width, y + height);
  ctx.lineTo(x, y + height);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

function drawChart(list) {
  const canvas = document.getElementById('sleepChart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  // Match the canvas's backing resolution to its CSS size for crisp
  // rendering on high-DPI screens.
  const cssWidth = canvas.clientWidth;
  const cssHeight = canvas.clientHeight;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = cssWidth * dpr;
  canvas.height = cssHeight * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssWidth, cssHeight);

  const recent = getSortedEntries(list, 'asc').slice(-7);

  if (recent.length === 0) {
    ctx.fillStyle = '#8482a8';
    ctx.font = '14px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('No sleep data yet', cssWidth / 2, cssHeight / 2);
    return;
  }

  const padding = { top: 20, right: 16, bottom: 32, left: 40 };
  const chartWidth = cssWidth - padding.left - padding.right;
  const chartHeight = cssHeight - padding.top - padding.bottom;

  const maxDuration = Math.max(8, ...recent.map((entry) => entry.durationHours));
  const yMax = Math.ceil(maxDuration / 2) * 2;
  const ySteps = 4;

  // Gridlines + y-axis (hours) labels.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.fillStyle = '#b9b8d9';
  ctx.font = '11px "Segoe UI", sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 1;
  for (let i = 0; i <= ySteps; i += 1) {
    const value = (yMax / ySteps) * i;
    const y = padding.top + chartHeight - (value / yMax) * chartHeight;
    ctx.beginPath();
    ctx.moveTo(padding.left, y);
    ctx.lineTo(padding.left + chartWidth, y);
    ctx.stroke();
    ctx.fillText(`${value}h`, padding.left - 8, y);
  }

  // Bars + x-axis (day) labels.
  const barSlot = chartWidth / recent.length;
  const barWidth = Math.min(36, barSlot * 0.6);
  const gradient = ctx.createLinearGradient(0, padding.top, 0, padding.top + chartHeight);
  gradient.addColorStop(0, '#b6a8ff');
  gradient.addColorStop(1, '#6a5acd');

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  recent.forEach((entry, i) => {
    const barHeight = (entry.durationHours / yMax) * chartHeight;
    const x = padding.left + barSlot * i + (barSlot - barWidth) / 2;
    const y = padding.top + chartHeight - barHeight;

    ctx.fillStyle = gradient;
    drawRoundedRectPath(ctx, x, y, barWidth, Math.max(barHeight, 1), 4);
    ctx.fill();

    ctx.fillStyle = '#b9b8d9';
    const label = parseLocalDate(entry.date).toLocaleDateString(undefined, { weekday: 'short' });
    ctx.fillText(label, x + barWidth / 2, padding.top + chartHeight + 8);
  });
}

function handleResize() {
  clearTimeout(resizeTimeoutId);
  resizeTimeoutId = setTimeout(() => drawChart(entries), 150);
}

/* --------------------------------------------------------------------
   Init
   -------------------------------------------------------------------- */

function init() {
  entries = loadEntries();

  setDefaultDate();
  bindQualitySelector();
  bindHistoryDelegation();
  document.getElementById('sleep-form').addEventListener('submit', handleFormSubmit);
  window.addEventListener('resize', handleResize);

  renderHistory(entries);
  updateStats(entries);
  drawChart(entries);
}

init();
