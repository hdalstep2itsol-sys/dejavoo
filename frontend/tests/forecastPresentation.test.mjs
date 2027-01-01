import assert from "node:assert/strict";
import test from "node:test";
import {
  formatForecastCount,
  formatForecastPercent,
  formatForecastReadyAt,
  formatForecastRemainingTime,
} from "../src/dashboards/forecastPresentation.ts";

test("forecast counts are rounded only for presentation", () => {
  assert.equal(formatForecastCount("59.49"), "59");
  assert.equal(formatForecastCount("59.50"), "60");
  assert.equal(formatForecastCount("70.786"), "71");
  assert.equal(formatForecastCount(null), "Unavailable");
  assert.equal(formatForecastCount("not-a-number"), "Unavailable");
});

test("forecast fill and remaining time are readable", () => {
  assert.equal(formatForecastPercent("86.75"), "87%");
  assert.equal(formatForecastRemainingTime("0.5"), "1 hour remaining");
  assert.equal(formatForecastRemainingTime("26.2"), "1 day, 3 hours remaining");
  assert.equal(formatForecastRemainingTime("48"), "2 days, 0 hours remaining");
  assert.equal(formatForecastRemainingTime("0"), "0 hours remaining");
  assert.equal(formatForecastRemainingTime(null), "Unavailable");
});

test("forecast readiness includes date and time without inventing missing dates", () => {
  assert.notEqual(formatForecastReadyAt("2026-12-01T12:30:00Z"), "Unavailable");
  assert.equal(formatForecastReadyAt(null), "Unavailable");
  assert.equal(formatForecastReadyAt("invalid"), "Unavailable");
});
