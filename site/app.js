const STORAGE_KEY = 'quanta-offclock-settings-v1';
const DAILY_KEY = 'quanta-offclock-day-v1';
const LAST_EARNINGS_KEY = 'quanta-offclock-last-earnings-v1';
const SHUTDOWN_KEY = 'quanta-offclock-shutdown-until-v1';
const ACTIVE_SHIFT_KEY = 'quanta-offclock-active-shift-v1';
const DEFAULTS = { salary: '', start: '07:00', end: '16:00', transportBus: false, showRate: true };
const OVERTIME_HOURS = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

export function resetDailySettings(current) {
  return {
    ...DEFAULTS,
    salary: current?.salary ?? '',
    start: current?.start ?? DEFAULTS.start,
    end: current?.end ?? DEFAULTS.end,
    transportBus: current?.transportBus === true,
    showRate: current?.showRate !== false,
  };
}

export function createPostReminderState(currentSettings, finalEarnings) {
  return {
    settings: resetDailySettings(currentSettings),
    lastEarnings: Number.isFinite(finalEarnings) ? Math.max(0, finalEarnings) : 0,
  };
}

export function createDailyResetState(currentSettings, currentEarnings) {
  return {
    settings: resetDailySettings(currentSettings),
    lastEarnings: Number.isFinite(currentEarnings) && currentEarnings >= 0 ? currentEarnings : null,
    selectedOvertime: 0,
    turboMode: false,
    hasStarted: false,
  };
}

export function restoreActiveShiftSnapshot(snapshot, now) {
  if (!snapshot || !Number.isFinite(snapshot.startMs) || !Number.isFinite(snapshot.endMs) || snapshot.endMs <= snapshot.startMs) return null;
  const start = new Date(snapshot.startMs);
  const end = new Date(snapshot.endMs);
  if (localDateKey(start) !== localDateKey(now)) return null;
  if (![0, ...OVERTIME_HOURS].includes(snapshot.selectedOvertime)) return null;
  return {
    shift: { start, end, durationMs: end.getTime() - start.getTime() },
    selectedOvertime: snapshot.selectedOvertime,
    turboMode: snapshot.turboMode === true,
  };
}

export function getReminderSecondsRemaining(deadlineMs, nowMs) {
  return Math.ceil(Math.max(0, deadlineMs - nowMs) / 1000);
}

function localDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
const $ = (id) => document.getElementById(id);

export function parseTime(value) {
  const match = /^(\d{2}):(\d{2})$/.exec(value ?? '');
  if (!match) return null;
  const hours = Number(match[1]), minutes = Number(match[2]);
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}

export function getShift(startDate, startText, endText, overtimeHours = 0) {
  const startMinutes = parseTime(startText), endMinutes = parseTime(endText);
  if (startMinutes === null || endMinutes === null) return null;
  const start = new Date(startDate);
  start.setHours(Math.floor(startMinutes / 60), startMinutes % 60, 0, 0);
  let end;
  if (overtimeHours > 0) {
    end = new Date(start.getTime() + (9.5 + overtimeHours) * 3_600_000);
  } else {
    end = new Date(startDate);
    end.setHours(Math.floor(endMinutes / 60), endMinutes % 60, 0, 0);
    if (end <= start) end.setDate(end.getDate() + 1);
  }
  return { start, end, durationMs: end - start };
}

export function calculateEarnings(elapsedSeconds, salary, turbo = false, transportBus = false) {
  if (!Number.isFinite(salary) || salary <= 0 || !Number.isFinite(elapsedSeconds)) return { amount: 0, ratePerSecond: 0 };
  const elapsed = Math.max(0, elapsedSeconds);
  const daily = salary / 22;
  const regularRate = daily / (9 * 3600);
  const transportAllowance = transportBus ? 0 : 600;
  const overtimeBase = (salary + transportAllowance + 1210 + 720) / 240;
  if (turbo) {
    const ratePerSecond = overtimeBase * 2 / 3600;
    return { amount: elapsed * ratePerSecond, ratePerSecond };
  }
  if (elapsed > 11.5 * 3600) {
    const ratePerSecond = overtimeBase * (5 / 3) / 3600;
    const amount = daily + overtimeBase * (4 / 3) * 2 + (elapsed - 11.5 * 3600) * ratePerSecond;
    return { amount, ratePerSecond };
  }
  if (elapsed > 9.5 * 3600) {
    const ratePerSecond = overtimeBase * (4 / 3) / 3600;
    return { amount: daily + (elapsed - 9.5 * 3600) * ratePerSecond, ratePerSecond };
  }
  if (elapsed > 9 * 3600) return { amount: daily, ratePerSecond: 0 };
  return { amount: elapsed * regularRate, ratePerSecond: regularRate };
}

export function calculateShiftEarnings(shift, now, salary, turbo = false, transportBus = false) {
  const elapsedSeconds = shift
    ? Math.max(0, Math.min(shift.durationMs / 1000, (now - shift.start) / 1000))
    : 0;
  return calculateEarnings(elapsedSeconds, salary, turbo, transportBus);
}

function loadLastEarnings() {
  const saved = localStorage.getItem(LAST_EARNINGS_KEY);
  if (saved === null) return null;
  const amount = Number(saved);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved || typeof saved !== 'object') return { ...DEFAULTS };
    return { ...DEFAULTS, salary: saved.salary ?? '', start: saved.start ?? DEFAULTS.start, end: saved.end ?? DEFAULTS.end, transportBus: saved.transportBus === true, showRate: saved.showRate !== false };
  } catch { return { ...DEFAULTS }; }
}

function saveActiveShift() {
  if (!hasStarted || !shift) return;
  localStorage.setItem(ACTIVE_SHIFT_KEY, JSON.stringify({
    startMs: shift.start.getTime(),
    endMs: shift.end.getTime(),
    selectedOvertime,
    turboMode,
  }));
}

function restoreActiveShift(now) {
  if (shutdownUntil > 0) return false;
  try {
    const snapshot = JSON.parse(localStorage.getItem(ACTIVE_SHIFT_KEY));
    if (snapshot && Number.isFinite(snapshot.startMs) && Number.isFinite(snapshot.endMs)
      && snapshot.endMs > snapshot.startMs
      && snapshot.startMs < now.getTime()
      && localDateKey(new Date(snapshot.startMs)) !== localDateKey(now)) {
      const endedShift = {
        start: new Date(snapshot.startMs),
        end: new Date(snapshot.endMs),
        durationMs: snapshot.endMs - snapshot.startMs,
      };
      lastEarnings = calculateShiftEarnings(endedShift, endedShift.end, Number(settings.salary), snapshot.turboMode === true, settings.transportBus).amount;
      localStorage.setItem(LAST_EARNINGS_KEY, String(lastEarnings));
      localStorage.removeItem(ACTIVE_SHIFT_KEY);
      return false;
    }
    const restored = restoreActiveShiftSnapshot(snapshot, now);
    if (!restored) {
      localStorage.removeItem(ACTIVE_SHIFT_KEY);
      return false;
    }
    shift = restored.shift;
    selectedOvertime = restored.selectedOvertime;
    turboMode = restored.turboMode;
    hasStarted = true;
    $('end-time').textContent = formatTime(shift.end);
    $('cross-day').textContent = shift.end.toDateString() !== shift.start.toDateString() ? '（已跨日）' : '';
    const overtimeButton = [...document.querySelectorAll('.overtime-button')]
      .find((button) => Number(button.dataset.hours) === selectedOvertime);
    document.querySelectorAll('.overtime-button').forEach((button) => {
      button.classList.toggle('selected', button === overtimeButton);
      button.classList.toggle('selected-danger', button === overtimeButton && selectedOvertime > 4);
    });
    $('turbo-button').classList.toggle('turbo-on', turboMode);
    $('turbo-button').setAttribute('aria-pressed', String(turboMode));
    $('turbo-button').textContent = turboMode ? 'Turbo 已啟用' : 'Turbo mode';
    return true;
  } catch {
    localStorage.removeItem(ACTIVE_SHIFT_KEY);
    return false;
  }
}

let settings = typeof localStorage === 'undefined' ? { ...DEFAULTS } : loadSettings();
let lastEarnings = typeof localStorage === 'undefined' ? null : loadLastEarnings();
let savedShutdownUntil = typeof localStorage === 'undefined' ? 0 : Number(localStorage.getItem(SHUTDOWN_KEY));
let selectedOvertime = 0;
let turboMode = false;
let showRate = settings.showRate !== false;
let hasStarted = false;
let hasEnded = false;
let shift = null;
let frozenEarnings = null;
let shutdownUntil = Number.isFinite(savedShutdownUntil) && savedShutdownUntil > 0 ? savedShutdownUntil : 0;

function rollOverDailyState(now) {
  if (typeof localStorage === 'undefined') return;
  const today = localDateKey(now);
  const savedDay = localStorage.getItem(DAILY_KEY);
  if (!savedDay) {
    localStorage.setItem(DAILY_KEY, today);
    return;
  }
  if (savedDay === today) return;

  const resetState = createDailyResetState(settings, lastEarnings);
  settings = resetState.settings;
  lastEarnings = resetState.lastEarnings;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  localStorage.removeItem(SHUTDOWN_KEY);
  localStorage.removeItem(ACTIVE_SHIFT_KEY);
  localStorage.setItem(DAILY_KEY, today);
  selectedOvertime = resetState.selectedOvertime;
  turboMode = resetState.turboMode;
  hasEnded = false;
  frozenEarnings = null;
  shutdownUntil = 0;
  hasStarted = resetState.hasStarted;
  applyShift(0);
  $('turbo-button').classList.remove('turbo-on');
  $('turbo-button').setAttribute('aria-pressed', 'false');
  $('turbo-button').textContent = 'Turbo mode';
  document.querySelectorAll('.overtime-button').forEach((button) => button.classList.remove('selected', 'selected-danger'));
}

function formatMoney(amount) { return new Intl.NumberFormat('zh-TW', { style: 'currency', currency: 'TWD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount); }
function formatTime(date) { return new Intl.DateTimeFormat('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false }).format(date); }
function setLed(state, label) {
  $('led').className = `led ${state}`;
  $('led-label').textContent = label;
}
function applyShift(overtime = selectedOvertime) {
  const anchor = new Date();
  shift = getShift(anchor, settings.start, settings.end, overtime);
  if (!shift) return false;
  $('end-time').textContent = formatTime(shift.end);
  $('cross-day').textContent = shift.end.toDateString() !== shift.start.toDateString() ? '（已跨日）' : '';
  return true;
}
function start() {
  if (!applyShift()) return;
  lastEarnings = null;
  localStorage.removeItem(LAST_EARNINGS_KEY);
  localStorage.removeItem(SHUTDOWN_KEY);
  hasStarted = true;
  hasEnded = false;
  frozenEarnings = null;
  shutdownUntil = 0;
  saveActiveShift();
  update();
}
function clean() {
  selectedOvertime = 0;
  turboMode = false;
  $('turbo-button').classList.remove('turbo-on');
  $('turbo-button').setAttribute('aria-pressed', 'false');
  $('turbo-button').textContent = 'Turbo mode';
  document.querySelectorAll('.overtime-button').forEach((button) => button.classList.remove('selected', 'selected-danger'));
  const startMinutes = parseTime(settings.start);
  if (startMinutes !== null) {
    const end = new Date();
    const cleanEnd = new Date(end.getFullYear(), end.getMonth(), end.getDate(), Math.floor(startMinutes / 60), startMinutes % 60);
    cleanEnd.setTime(cleanEnd.getTime() + 9 * 3_600_000);
    const cutoff = new Date(cleanEnd); cutoff.setHours(18, 0, 0, 0);
    const normalEnd = cleanEnd > cutoff ? cutoff : cleanEnd;
    settings.end = `${String(normalEnd.getHours()).padStart(2, '0')}:${String(normalEnd.getMinutes()).padStart(2, '0')}`;
    $('end-input').value = settings.end;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  }
  start();
}
function selectOvertime(hours, button) {
  selectedOvertime = hours;
  document.querySelectorAll('.overtime-button').forEach((item) => {
    item.classList.toggle('selected', item === button);
    item.classList.toggle('selected-danger', item === button && hours > 4);
  });
  start();
}
function renderOvertimeButtons() {
  $('overtime-grid').replaceChildren(...OVERTIME_HOURS.map((hours) => {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'button overtime-button'; button.dataset.hours = String(hours); button.textContent = `+${hours}h`;
    button.setAttribute('aria-label', `設定加班 ${hours} 小時`);
    button.addEventListener('click', () => selectOvertime(hours, button));
    return button;
  }));
}
function resetAfterReminder() {
  const finalEarnings = frozenEarnings?.amount ?? lastEarnings
    ?? calculateShiftEarnings(shift, new Date(), Number(settings.salary), turboMode, settings.transportBus).amount;
  const state = createPostReminderState(settings, finalEarnings);
  settings = state.settings;
  lastEarnings = state.lastEarnings;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  localStorage.setItem(LAST_EARNINGS_KEY, String(lastEarnings));

  selectedOvertime = 0;
  turboMode = false;
  hasStarted = false;
  hasEnded = false;
  shift = null;
  frozenEarnings = null;
  shutdownUntil = 0;
  localStorage.removeItem(SHUTDOWN_KEY);
  localStorage.removeItem(ACTIVE_SHIFT_KEY);
  applyShift(0);
  $('turbo-button').classList.remove('turbo-on');
  $('turbo-button').setAttribute('aria-pressed', 'false');
  $('turbo-button').textContent = 'Turbo mode';
  $('rate').hidden = !showRate;
  $('rate-toggle').textContent = showRate ? '隱藏每秒薪資' : '顯示每秒薪資';
  document.querySelectorAll('.overtime-button').forEach((button) => button.classList.remove('selected', 'selected-danger'));
  update();
}

function update() {
  const now = new Date();
  if (shutdownUntil > 0) {
    if (now.getTime() >= shutdownUntil) {
      resetAfterReminder();
      return;
    }
    renderShutdownReminder(now);
    return;
  }
  rollOverDailyState(now);
  $('today-label').textContent = new Intl.DateTimeFormat('zh-TW', { dateStyle: 'full' }).format(now);
  $('clock').textContent = `現在時間 ${new Intl.DateTimeFormat('zh-TW', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(now)}`;
  if (!hasStarted || !shift) {
    $('status-message').textContent = settings.salary ? '按下 START 開始倒數，或選擇加班時數。' : '請先從齒輪輸入月薪，再開始倒數。';
    $('greeting').textContent = '準備開始新一輪';
    $('countdown').hidden = true;
    $('hours').textContent = $('minutes').textContent = $('seconds').textContent = '00';
    $('progress-label').textContent = '待命'; $('progress-bar').style.width = '0%';
    $('earned').textContent = lastEarnings !== null
      ? formatMoney(lastEarnings)
      : (settings.salary ? formatMoney(0) : '尚未設定月薪');
    $('salary-note').textContent = lastEarnings !== null
      ? '上次班次累計（按 START 開始新一輪）'
      : (settings.salary ? '開始工作後即時計算' : '請從齒輪輸入月薪');
    $('rate').textContent = '—'; setLed('green', '待命中');
    return;
  }
  $('countdown').hidden = false;
  const remainingMs = Math.max(0, shift.end - now);
  const elapsedSeconds = Math.max(0, Math.min(shift.durationMs / 1000, (now - shift.start) / 1000));
  const totalSeconds = shift.durationMs / 1000;
  const progress = Math.min(100, Math.max(0, totalSeconds > 0 ? elapsedSeconds / totalSeconds * 100 : 0));
  $('hours').textContent = String(Math.floor(remainingMs / 3_600_000)).padStart(2, '0');
  $('minutes').textContent = String(Math.floor(remainingMs % 3_600_000 / 60_000)).padStart(2, '0');
  $('seconds').textContent = String(Math.floor(remainingMs % 60_000 / 1000)).padStart(2, '0');
  $('progress-label').textContent = `${Math.floor(progress)}%`; $('progress-bar').style.width = `${progress}%`;
  const calculatedEarnings = calculateShiftEarnings(shift, now, Number(settings.salary), turboMode, settings.transportBus);
  let earnings = calculatedEarnings;
  if (remainingMs <= 0) {
    if (frozenEarnings === null) {
      frozenEarnings = calculatedEarnings;
      lastEarnings = frozenEarnings.amount;
      localStorage.setItem(LAST_EARNINGS_KEY, String(lastEarnings));
    }
    earnings = frozenEarnings;
  } else {
    frozenEarnings = null;
  }
  $('earned').textContent = settings.salary ? formatMoney(earnings.amount) : '尚未設定月薪';
  $('salary-note').textContent = turboMode ? 'Turbo：依 2 倍時薪估算' : '含原版津貼與加班倍率';
  $('rate').textContent = `${formatMoney(earnings.ratePerSecond)}／秒`;
  if (remainingMs > 0) {
    $('greeting').textContent = '離下班，還有'; $('status-message').textContent = selectedOvertime ? `加班 ${selectedOvertime} 小時已套用` : '每一秒都在靠近自由。';
    if (remainingMs <= 3000) setLed(Math.floor(Date.now() / 500) % 2 ? 'blink-red' : 'blink-white', '即將下班');
    else setLed('green', '計時中');
    return;
  }
  hasEnded = true;
  $('countdown').hidden = true;
  $('greeting').textContent = '下班時間到了！';
  $('progress-label').textContent = '100%'; $('progress-bar').style.width = '100%';
  if (!shutdownUntil) {
    shutdownUntil = shift.end.getTime() + 300_000;
    localStorage.setItem(SHUTDOWN_KEY, String(shutdownUntil));
    localStorage.removeItem(ACTIVE_SHIFT_KEY);
  }
  const warningSeconds = getReminderSecondsRemaining(shutdownUntil, now.getTime());
  if (warningSeconds > 0) {
    const blink = Math.floor(Date.now() / 500) % 2 === 0;
    setLed(blink ? 'blink-red' : 'blink-white', `下班提醒 ${String(Math.floor(warningSeconds / 60)).padStart(2, '0')}:${String(warningSeconds % 60).padStart(2, '0')}`);
    $('status-message').textContent = '辛苦了！下班提醒倒數 5 分鐘。';
  } else {
    resetAfterReminder();
  }
}

function renderShutdownReminder(now) {
  $('today-label').textContent = new Intl.DateTimeFormat('zh-TW', { dateStyle: 'full' }).format(now);
  $('clock').textContent = `現在時間 ${new Intl.DateTimeFormat('zh-TW', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(now)}`;
  $('hours').textContent = $('minutes').textContent = $('seconds').textContent = '00';
  $('countdown').hidden = true;
  $('progress-label').textContent = '100%'; $('progress-bar').style.width = '100%';
  $('greeting').textContent = '下班時間到了！';
  $('earned').textContent = lastEarnings !== null ? formatMoney(lastEarnings) : formatMoney(0);
  $('salary-note').textContent = '本次班次最終累計';
  $('rate').textContent = '—';
  const warningSeconds = getReminderSecondsRemaining(shutdownUntil, now.getTime());
  const blink = Math.floor(now.getTime() / 500) % 2 === 0;
  setLed(blink ? 'blink-red' : 'blink-white', `下班提醒 ${String(Math.floor(warningSeconds / 60)).padStart(2, '0')}:${String(warningSeconds % 60).padStart(2, '0')}`);
  $('status-message').textContent = '辛苦了！下班提醒倒數 5 分鐘。';
}
function openSettings() {
  $('salary-input').value = settings.salary; $('start-input').value = settings.start; $('end-input').value = settings.end;
  $('transport-bus-input').checked = settings.transportBus;
  $('form-error').textContent = ''; $('settings-dialog').showModal();
}

if (typeof document !== 'undefined') {
  renderOvertimeButtons();
  $('settings-open').addEventListener('click', openSettings);
  $('settings-close').addEventListener('click', () => $('settings-dialog').close());
  $('settings-cancel').addEventListener('click', () => $('settings-dialog').close());
  $('settings-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const salary = $('salary-input').value.trim();
    const startValue = $('start-input').value, endValue = $('end-input').value;
    if (salary && (!Number.isFinite(Number(salary)) || Number(salary) <= 0)) { $('form-error').textContent = '月薪請輸入大於 0 的數字，或留空稍後設定。'; return; }
    if (parseTime(startValue) === null || parseTime(endValue) === null || startValue === endValue) { $('form-error').textContent = '請輸入有效的上班與下班時間。'; return; }
    settings = { salary, start: startValue, end: endValue, transportBus: $('transport-bus-input').checked, showRate };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); selectedOvertime = 0;
    $('settings-dialog').close();
    if (lastEarnings !== null && !hasStarted) {
      applyShift(0);
      update();
    } else {
      start();
    }
  });
  $('rate-toggle').addEventListener('click', () => {
    showRate = !showRate; $('rate').hidden = !showRate;
    $('rate-toggle').textContent = showRate ? '隱藏每秒薪資' : '顯示每秒薪資';
    settings.showRate = showRate;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  });
  $('turbo-button').addEventListener('click', () => {
    if (!turboMode && !window.confirm('週六加班有害健康，是否確定執行？')) return;
    turboMode = !turboMode;
    $('turbo-button').classList.toggle('turbo-on', turboMode);
    $('turbo-button').setAttribute('aria-pressed', String(turboMode));
    $('turbo-button').textContent = turboMode ? 'Turbo 已啟用' : 'Turbo mode'; saveActiveShift(); update();
  });
  $('start-button').addEventListener('click', start);
  $('clean-button').addEventListener('click', clean);
  $('rate').hidden = !showRate;
  $('rate-toggle').textContent = showRate ? '隱藏每秒薪資' : '顯示每秒薪資';
  if (!restoreActiveShift(new Date())) applyShift(0);
  update();
  setInterval(update, 250);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      location.reload();
    });

    const checkForUpdate = async () => {
      try {
        const registration = await navigator.serviceWorker.register('./service-worker.js', { updateViaCache: 'none' });
        await registration.update();
      } catch (error) {
        console.error('Service worker update check failed', error);
      }
    };

    window.addEventListener('load', checkForUpdate, { once: true });
    // iOS may suspend Home Screen apps between launches; check whenever the app returns.
    window.addEventListener('pageshow', () => { if (document.readyState === 'complete') { update(); checkForUpdate(); } });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') { update(); checkForUpdate(); }
    });
  }
}

