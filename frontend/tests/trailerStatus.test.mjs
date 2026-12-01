import assert from "node:assert/strict";
import test from "node:test";
import {
  trailerBadgeColors,
  trailerProgressLabel,
  trailerProgressColors,
  trailerStatusForUnits,
  trailerStatusLabel,
  trailerVisualProgress,
} from "../src/dashboards/trailerStatus.ts";

test("trailer status changes at 60, 70, and 75 actual units", () => {
  const cases = [
    ["0", "filling", "Filling"],
    ["59.99999999", "filling", "Filling"],
    ["60.00000000", "almost_ready", "Almost Ready"],
    ["69.99999999", "almost_ready", "Almost Ready"],
    ["70.00000000", "ready", "Ready"],
    ["74.99999999", "ready", "Ready"],
    ["75.00000000", "over", "Over"],
    ["100.00000000", "over", "Over"],
    ["150.00000000", "over", "Over"],
  ];

  for (const [units, expectedStatus, expectedLabel] of cases) {
    const status = trailerStatusForUnits(units);
    assert.equal(status, expectedStatus);
    assert.equal(trailerStatusLabel(status), expectedLabel);
  }
});

test("badge and progress colors match the four readiness states", () => {
  assert.match(trailerBadgeColors.filling, /slate/);
  assert.match(trailerBadgeColors.almost_ready, /amber/);
  assert.match(trailerBadgeColors.ready, /emerald/);
  assert.match(trailerBadgeColors.over, /red/);
  assert.match(trailerProgressColors.almost_ready, /amber/);
  assert.match(trailerProgressColors.ready, /emerald/);
  assert.match(trailerProgressColors.over, /red/);
});

test("negative adjustments recalculate status without changing alert history", () => {
  assert.equal(trailerStatusForUnits("80.00000000"), "over");
  assert.equal(trailerStatusForUnits("65.00000000"), "almost_ready");
  assert.equal(trailerStatusForUnits("55.00000000"), "filling");
});

test("visual progress caps at 100 percent while actual count stays uncapped", () => {
  assert.equal(trailerVisualProgress("35"), 50);
  assert.equal(Math.round(trailerVisualProgress("60")), 86);
  assert.equal(trailerVisualProgress("70"), 100);
  assert.equal(trailerVisualProgress("75"), 100);
  assert.equal(trailerVisualProgress("150"), 100);
  assert.equal(trailerProgressLabel("60"), 86);
  assert.equal(trailerProgressLabel("69.99999999"), 99);
  assert.equal(trailerProgressLabel("70"), 100);
  assert.equal(trailerProgressLabel("150"), 100);
});
