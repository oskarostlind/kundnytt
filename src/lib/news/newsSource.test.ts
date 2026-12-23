import assert from "node:assert/strict";
import test from "node:test";

import { isAggregatorUrl, resolveNewsSource, splitTrailingSource } from "./newsSource.ts";

const GOOGLE = "https://news.google.com/rss/articles/CBMiXkFVX3lxTE5abc?oc=5";

test("en riktig adress ger domänen som källa", () => {
  assert.deepEqual(
    resolveNewsSource({
      title: "Intäkten ner för AX Bolagen",
      snippet: null,
      url: "https://www.sla.se/ekonomi/xr",
    }),
    { headline: "Intäkten ner för AX Bolagen", source: "sla.se" },
  );
});

test("Google News: publicisten ur rubrikens suffix, och suffixet bort ur rubriken", () => {
  assert.deepEqual(
    resolveNewsSource({
      title: "Sterners Specialfabrik säljer sängar till regionen - Dalademokraten",
      snippet: null,
      url: GOOGLE,
    }),
    { headline: "Sterners Specialfabrik säljer sängar till regionen", source: "Dalademokraten" },
  );
});

test("Google News: publicisten ur ingressen 'Rubrik Publicist'", () => {
  assert.deepEqual(
    resolveNewsSource({
      title: "Sterners Specialfabrik nyanställer",
      snippet: "Sterners Specialfabrik nyanställer  Falu Kuriren",
      url: GOOGLE,
    }),
    { headline: "Sterners Specialfabrik nyanställer", source: "Falu Kuriren" },
  );
});

test("Google News utan spår av publicist: ingen källa, aldrig news.google.com", () => {
  const result = resolveNewsSource({
    title: "Sterners Specialfabrik firar 50 år",
    snippet: "Företaget i Avesta har funnits sedan 1966 och firar med öppet hus för allmänheten.",
    url: GOOGLE,
  });

  assert.equal(result.source, null);
  assert.equal(result.headline, "Sterners Specialfabrik firar 50 år");
});

test("ett tankstreck i rubriken är inte en källa", () => {
  assert.deepEqual(splitTrailingSource("Målare föll från stege – skadade foten"), {
    head: "Målare föll från stege – skadade foten",
    source: null,
  });
  assert.equal(splitTrailingSource("Titel | INDUSTRInyheter.se").source, "INDUSTRInyheter.se");
});

test("aggregatorer känns igen", () => {
  assert.equal(isAggregatorUrl(GOOGLE), true);
  assert.equal(isAggregatorUrl("https://www.bing.com/news/apiclick.aspx?x=1"), true);
  assert.equal(isAggregatorUrl("https://nwt.se/a"), false);
});
