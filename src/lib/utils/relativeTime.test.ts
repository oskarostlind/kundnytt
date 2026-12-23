import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatRelativeSv } from "@/lib/utils/relativeTime";

const NOW = new Date("2026-09-02T12:00:00Z");

function at(msAgo: number): Date {
  return new Date(NOW.getTime() - msAgo);
}

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

describe("formatRelativeSv", () => {
  it("säger 'nyss' under en timme — och även vid liten klockskev framåt", () => {
    assert.equal(formatRelativeSv(at(30 * 60 * 1000), NOW), "nyss");
    assert.equal(formatRelativeSv(at(-2 * 60 * 1000), NOW), "nyss");
  });

  it("timmar under ett dygn, med singularform", () => {
    assert.equal(formatRelativeSv(at(1 * HOUR), NOW), "1 tim sedan");
    assert.equal(formatRelativeSv(at(5 * HOUR), NOW), "5 tim sedan");
  });

  it("'i går' mellan ett och två dygn", () => {
    assert.equal(formatRelativeSv(at(30 * HOUR), NOW), "i går");
  });

  it("dagar, veckor, månader och år i tur och ordning", () => {
    assert.equal(formatRelativeSv(at(3 * DAY), NOW), "3 dagar sedan");
    assert.equal(formatRelativeSv(at(21 * DAY), NOW), "3 v sedan");
    assert.equal(formatRelativeSv(at(90 * DAY), NOW), "3 mån sedan");
    assert.equal(formatRelativeSv(at(400 * DAY), NOW), "1 år sedan");
  });

  it("saknat datum blir ett ärligt 'okänt datum'", () => {
    assert.equal(formatRelativeSv(null, NOW), "okänt datum");
  });
});
