/**
 * Tillståndet för adminknappen "Kontrollera senaste 6 månaderna". Egen fil:
 * en `"use server"`-fil får bara exportera asynkrona funktioner.
 */
export interface ProcurementCheckState {
  status: "idle" | "done" | "partial" | "error";
  checked: number;
  won: number;
  lost: number;
  unknown: number;
  /** TED returnerade inte notisen, eller bolaget saknar org.nr. */
  unresolved: number;
  /** Oklassade rader kvar i urvalet efter körningen. */
  remaining: number;
  tedCalls: number;
  error: string | null;
}

export const EMPTY_PROCUREMENT_CHECK: ProcurementCheckState = {
  status: "idle",
  checked: 0,
  won: 0,
  lost: 0,
  unknown: 0,
  unresolved: 0,
  remaining: 0,
  tedCalls: 0,
  error: null,
};
