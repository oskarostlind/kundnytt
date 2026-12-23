import assert from "node:assert/strict";
import { test } from "node:test";
import type { ReportReasonValue } from "../news/reportPolicy.ts";
import {
  UNKNOWN_DOMAIN_LABEL,
  summarizeReports,
  type ReportRow,
} from "./reportDigest.ts";

function rapport(overrides: Partial<ReportRow> = {}): ReportRow {
  return {
    reason: "SPAM_SOURCE" as ReportReasonValue,
    sourceDomain: "skrap.example",
    subjectKey: "bergas ljusdal",
    companyName: "Bergas i Ljusdal AB",
    articleTitle: "Rubrik",
    articleUrl: "https://skrap.example/1",
    note: null,
    userId: "u1",
    createdAt: new Date("2026-08-14T08:00:00Z"),
    reviewedAt: null,
    ...overrides,
  };
}

test("rapporter grupperas per domän", () => {
  const digests = summarizeReports([
    rapport(),
    rapport({ sourceDomain: "annan.example" }),
    rapport(),
  ]);

  assert.equal(digests.length, 2);
  assert.equal(digests[0].domain, "skrap.example");
  assert.equal(digests[0].total, 2);
});

test("ett ensamt konto räcker inte för ett blockeringsförslag", () => {
  // MIN_USERS är regelns hela poäng: ett konto som rapporterar samma domän
  // fem gånger har en åsikt, två konton som gör det har hittat något.
  const [digest] = summarizeReports([rapport(), rapport(), rapport()]);

  assert.equal(digest.distinctUsers, 1);
  assert.match(digest.suggestion, /För tidigt/);
});

test("tre rapporter från två konton föreslår BLOCKED_DOMAINS", () => {
  const [digest] = summarizeReports([
    rapport(),
    rapport({ userId: "u2" }),
    rapport({ userId: "u2" }),
  ]);

  assert.equal(digest.distinctUsers, 2);
  assert.match(digest.suggestion, /BLOCKED_DOMAINS/);
});

test("fel bolag över flera bevakningar pekar på namnmatchningen", () => {
  const [digest] = summarizeReports([
    rapport({ reason: "WRONG_COMPANY" }),
    rapport({
      reason: "WRONG_COMPANY",
      subjectKey: "vitte",
      companyName: "Vitte AB",
      userId: "u2",
    }),
  ]);

  // Två olika bolag från samma sajt betyder att det inte är sajten som är fel.
  assert.equal(digest.distinctSubjects, 2);
  assert.match(digest.suggestion, /Namnmatchningen/);
});

test("fel bolag på en enda bevakning skyller inte på filtret", () => {
  const [digest] = summarizeReports([
    rapport({ reason: "WRONG_COMPANY" }),
    rapport({ reason: "WRONG_COMPANY", userId: "u2" }),
  ]);

  assert.equal(digest.distinctSubjects, 1);
  assert.match(digest.suggestion, /enskilt bolag/);
});

test("bolag utan tolkbar nyckel räknas på sitt namn", () => {
  const digests = summarizeReports([
    rapport({ subjectKey: null, companyName: "AB" }),
    rapport({ subjectKey: null, companyName: "HB", userId: "u2" }),
  ]);

  // Utan fallbacken hade tio olika bolag sett ut som ett enda "null".
  assert.equal(digests[0].distinctSubjects, 2);
});

test("otolkbara adresser hamnar i en egen hög med eget besked", () => {
  const [digest] = summarizeReports([rapport({ sourceDomain: null })]);

  assert.equal(digest.domain, UNKNOWN_DOMAIN_LABEL);
  assert.match(digest.suggestion, /Google News/);
});

test("ohanterade domäner sorteras före redan granskade", () => {
  const granskad = new Date("2026-08-13T08:00:00Z");

  const digests = summarizeReports([
    // Fler rapporter, men allt är avklarat.
    rapport({ sourceDomain: "gammal.example", reviewedAt: granskad }),
    rapport({ sourceDomain: "gammal.example", reviewedAt: granskad }),
    rapport({ sourceDomain: "gammal.example", reviewedAt: granskad }),
    rapport({ sourceDomain: "ny.example" }),
  ]);

  // Arbetsordning, inte popularitetsordning: en domän jag redan tittat på
  // ska inte ligga överst bara för att den är vanlig.
  assert.equal(digests[0].domain, "ny.example");
  assert.equal(digests[0].unreviewed, 1);
  assert.equal(digests[1].unreviewed, 0);
});

test("fritexterna kommer nyast först", () => {
  const [digest] = summarizeReports([
    rapport({
      note: "äldre",
      createdAt: new Date("2026-08-10T08:00:00Z"),
    }),
    rapport({
      note: "nyare",
      createdAt: new Date("2026-08-14T08:00:00Z"),
    }),
    rapport({ note: null }),
  ]);

  assert.equal(digest.notes.length, 2);
  assert.equal(digest.notes[0].note, "nyare");
});
