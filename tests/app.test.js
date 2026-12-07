import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateEarnings, calculateShiftEarnings, createDailyResetState, createPostReminderState, getReminderSecondsRemaining, getShift, parseTime, resetDailySettings, restoreActiveShiftSnapshot } from '../site/app.js';

test('countdown container has the id used by the app controller', () => {
  const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
  assert.match(html, /<div id="countdown" class="countdown"/);
});

test('reminder counts elapsed real time while the app is suspended', () => {
  const deadline = 301_000;
  assert.equal(getReminderSecondsRemaining(deadline, 180_000), 121);
  assert.equal(getReminderSecondsRemaining(deadline, 301_000), 0);
  assert.equal(getReminderSecondsRemaining(deadline, 400_000), 0);
});

test('daily reset preserves salary, transit choice, and configured work hours', () => {
  assert.deepEqual(
    resetDailySettings({ salary: '50350.5', start: '09:00', end: '18:00', transportBus: true }),
    { salary: '50350.5', start: '09:00', end: '18:00', transportBus: true, showRate: true },
  );
});

test('daily reset returns to idle and retains the last earnings until START', () => {
  assert.deepEqual(
    createDailyResetState({ salary: '50350.5', start: '09:00', end: '18:00', transportBus: true }, 1234.56),
    {
      settings: { salary: '50350.5', start: '09:00', end: '18:00', transportBus: true, showRate: true },
      lastEarnings: 1234.56,
      selectedOvertime: 0,
      turboMode: false,
      hasStarted: false,
    },
  );
});

test('active shift resumes on the same day and does not resume on the next day', () => {
  const snapshot = { startMs: new Date(2026, 0, 5, 7).getTime(), endMs: new Date(2026, 0, 5, 16).getTime(), selectedOvertime: 1.5, turboMode: true };
  const sameDay = restoreActiveShiftSnapshot(snapshot, new Date(2026, 0, 5, 12));
  assert.equal(sameDay.shift.end.getHours(), 16);
  assert.equal(sameDay.selectedOvertime, 1.5);
  assert.equal(sameDay.turboMode, true);
  assert.equal(restoreActiveShiftSnapshot(snapshot, new Date(2026, 0, 6, 8)), null);
});

test('five-minute reminder reset keeps final earnings and configured work hours', () => {
  assert.deepEqual(
    createPostReminderState(
      { salary: '50350.5', start: '09:00', end: '18:00', transportBus: true },
      1234.56,
    ),
    {
      settings: { salary: '50350.5', start: '09:00', end: '18:00', transportBus: true, showRate: true },
      lastEarnings: 1234.56,
    },
  );
});

test('hidden per-second pay preference survives daily and post-reminder resets', () => {
  const settings = { salary: '50350.5', start: '09:00', end: '18:00', transportBus: true, showRate: false };
  assert.equal(createDailyResetState(settings, 1234.56).settings.showRate, false);
  assert.equal(createPostReminderState(settings, 1234.56).settings.showRate, false);
});

test('parseTime accepts valid 24-hour time and rejects invalid values', () => {
  assert.equal(parseTime('08:30'), 510);
  assert.equal(parseTime('23:59'), 1439);
  assert.equal(parseTime('24:00'), null);
  assert.equal(parseTime('8:30'), null);
});

test('shift supports the original midnight crossing and overtime presets', () => {
  const date = new Date(2026, 0, 5, 12, 0);
  const overnight = getShift(date, '15:00', '00:00');
  assert.equal(overnight.end.getDate(), 6);
  assert.equal(overnight.durationMs, 9 * 3600000);
  const overtime = getShift(date, '07:00', '16:00', 1.5);
  assert.equal(overtime.end.getHours(), 18);
  assert.equal(overtime.end.getMinutes(), 0);
});

test('earnings stay capped when a shift is first opened after its end time', () => {
  const shift = getShift(new Date(2026, 0, 5, 12, 0), '07:00', '16:00');
  const salary = 50000;
  const atEnd = calculateShiftEarnings(shift, shift.end, salary);
  const afterEnd = calculateShiftEarnings(shift, new Date(shift.end.getTime() + 2 * 3600000), salary);
  assert.equal(afterEnd.amount, atEnd.amount);
  assert.equal(afterEnd.ratePerSecond, atEnd.ratePerSecond);
});

test('normal pay, unpaid half hour, overtime multipliers, and Turbo mode follow legacy rates', () => {
  const salary = 50000;
  assert.equal(calculateEarnings(0, salary).amount, 0);
  assert.equal(calculateEarnings(9 * 3600, salary).amount, salary / 22);
  assert.equal(calculateEarnings(9.5 * 3600, salary).amount, salary / 22);
  const at11_5 = calculateEarnings(11.5 * 3600, salary);
  assert.ok(Math.abs(at11_5.amount - (salary / 22 + (salary + 2530) / 240 * (4 / 3) * 2)) < 1e-8);
  const at12 = calculateEarnings(12 * 3600, salary);
  assert.ok(Math.abs(at12.ratePerSecond - (salary + 2530) / 240 * (5 / 3) / 3600) < 1e-8);
  const turbo = calculateEarnings(3600, salary, true);
  assert.ok(Math.abs(turbo.amount - (salary + 2530) / 240 * 2) < 1e-8);
  const busOvertime = calculateEarnings(10 * 3600, salary, false, true);
  assert.ok(Math.abs(busOvertime.ratePerSecond - (salary + 1930) / 240 * (4 / 3) / 3600) < 1e-8);
  const busTurbo = calculateEarnings(3600, salary, true, true);
  assert.ok(Math.abs(busTurbo.amount - (salary + 1930) / 240 * 2) < 1e-8);
});

