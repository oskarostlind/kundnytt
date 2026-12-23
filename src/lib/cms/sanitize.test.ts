import assert from "node:assert/strict";
import { test } from "node:test";
import { tvattaHtml } from "./sanitize.ts";

test("vanlig markdown-HTML går igenom orörd", () => {
  const html = "<h2>Rubrik</h2><p>Hej <strong>du</strong> och <em>du</em>.</p><ul><li>a</li></ul>";
  assert.equal(tvattaHtml(html), html);
});

test("skript, iframes och händelseattribut försvinner", () => {
  const ut = tvattaHtml(
    '<p onclick="x()">a</p><script>alert(1)</script><iframe src="https://e.x"></iframe><img src="https://bild.se/a.png" onerror="alert(1)">',
  );
  assert.ok(!/script|iframe|onclick|onerror|alert/i.test(ut), ut);
  assert.match(ut, /<img src="https:\/\/bild\.se\/a\.png" loading="lazy" alt="">/);
});

test("javascript:-länkar och http-bilder tas bort", () => {
  const ut = tvattaHtml('<a href="javascript:alert(1)">x</a><img src="http://osaker.se/a.png">');
  assert.equal(ut, "<a>x</a>");
});

test("externa länkar får rel, interna gör det inte", () => {
  assert.equal(
    tvattaHtml('<a href="https://ext.se">e</a><a href="/priser">i</a>'),
    '<a href="https://ext.se" rel="noopener noreferrer">e</a><a href="/priser">i</a>',
  );
});

test("okända taggar packas upp, h1 blir h2", () => {
  assert.equal(tvattaHtml("<h1>T</h1><div><span>text</span></div>"), "<h2>T</h2>text");
});
