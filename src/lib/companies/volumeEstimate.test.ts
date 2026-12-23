import assert from "node:assert/strict";
import { test } from "node:test";
import {
  estimateCompanyNewsVolume,
  type NewsFeedSearcher,
} from "./volumeEstimate.ts";
import type { SearchHit } from "@/lib/search/types";

function hit(url: string, daysAgo: number): SearchHit {
  return {
    title: "Rubrik",
    snippet: "Ingress",
    url,
    publishedAt: new Date(Date.now() - daysAgo * 86_400_000),
  };
}

function fakeSearcher(hits: SearchHit[]): NewsFeedSearcher {
  return {
    async searchForCompany() {
      return hits;
    },
  };
}

function failingSearcher(): NewsFeedSearcher {
  return {
    async searchForCompany() {
      throw new Error("källan svarade inte");
    },
  };
}

test("ett litet bolag med få träffar flaggas inte", async () => {
  const hits = [hit("https://a.se/1", 1), hit("https://a.se/2", 2)];
  const result = await estimateCompanyNewsVolume(
    "Litet Bolag AB",
    fakeSearcher(hits),
  );

  assert.equal(result.ok, true);
  assert.equal(result.isHighVolume, false);
});

test("ett stort bolag med många färska träffar flaggas som högvolym", async () => {
  const hits = Array.from({ length: 20 }, (_, index) =>
    hit(`https://a.se/${index}`, index % 3),
  );
  const result = await estimateCompanyNewsVolume("Stort Bolag AB", fakeSearcher(hits));

  assert.equal(result.ok, true);
  assert.equal(result.isHighVolume, true);
});

test("registerdomäner räknas inte in i volymen", async () => {
  const hits = [
    { ...hit("https://allabolag.se/1", 1) },
    { ...hit("https://allabolag.se/2", 1) },
  ];
  const result = await estimateCompanyNewsVolume(
    "Registerdomän Bolag AB",
    fakeSearcher(hits),
  );

  assert.equal(result.itemCount, 0);
  assert.equal(result.isHighVolume, false);
});

test("ett fel från källan ger ok:false, aldrig ett kastat undantag", async () => {
  const result = await estimateCompanyNewsVolume(
    "Felande Källa Bolag AB",
    failingSearcher(),
  );

  assert.equal(result.ok, false);
  assert.equal(result.isHighVolume, false);
});

test("ett tomt namn kostar inget nätverksanrop", async () => {
  let called = false;
  const searcher: NewsFeedSearcher = {
    async searchForCompany() {
      called = true;
      return [];
    },
  };

  const result = await estimateCompanyNewsVolume("   ", searcher);

  assert.equal(result.ok, true);
  assert.equal(called, false);
});

test("samma bolagsnamn cachas — andra anropet når inte källan", async () => {
  let calls = 0;
  const searcher: NewsFeedSearcher = {
    async searchForCompany() {
      calls += 1;
      return [hit("https://a.se/1", 1)];
    },
  };

  const uniqueName = `Cache Test Bolag ${Date.now()} AB`;
  await estimateCompanyNewsVolume(uniqueName, searcher);
  await estimateCompanyNewsVolume(uniqueName, searcher);

  assert.equal(calls, 1);
});
