import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { subscriptionToState } from "@/lib/billing/subscriptionState";

describe("subscriptionToState", () => {
  it("härleder planen ur prisets lookup key", () => {
    const state = subscriptionToState({
      status: "active",
      items: {
        data: [
          {
            current_period_end: 1_800_000_000,
            price: { lookup_key: "kundnytt_proffs_monthly" },
          },
        ],
      },
    });

    assert.equal(state.plan, "PROFFS");
    assert.equal(state.subscriptionStatus, "active");
    assert.deepEqual(state.currentPeriodEnd, new Date(1_800_000_000 * 1000));
  });

  it("faller tillbaka på metadata när lookup key saknas", () => {
    const state = subscriptionToState({
      status: "active",
      metadata: { plan: "START" },
      items: { data: [{ price: {} }] },
    });

    assert.equal(state.plan, "START");
  });

  it("lookup key vinner över metadata — den följer med planbyten i portalen", () => {
    const state = subscriptionToState({
      status: "active",
      metadata: { plan: "START" },
      items: {
        data: [{ price: { lookup_key: "kundnytt_proffs_monthly" } }],
      },
    });

    assert.equal(state.plan, "PROFFS");
  });

  it("läser periodslut ur det äldre toppnivåfältet när raden saknar det", () => {
    const state = subscriptionToState({
      status: "active",
      current_period_end: 1_790_000_000,
      items: { data: [{ price: { lookup_key: "kundnytt_start_monthly" } }] },
    });

    assert.deepEqual(state.currentPeriodEnd, new Date(1_790_000_000 * 1000));
  });

  it("okänd plan och saknad period blir null, inte ett kast", () => {
    const state = subscriptionToState({
      status: "canceled",
      metadata: { plan: "nonsens" },
      items: { data: [{ price: { lookup_key: "nagot_annat" } }] },
    });

    assert.equal(state.plan, null);
    assert.equal(state.currentPeriodEnd, null);
    assert.equal(state.subscriptionStatus, "canceled");
  });
});
