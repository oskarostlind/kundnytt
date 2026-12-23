import assert from "node:assert/strict";
import { test } from "node:test";
import { isTransientDbError, withDbRetry } from "./withDbRetry.ts";

/** Ingen väntan i testerna — vi mäter beslut, inte klocka. */
const utanVantan = async (): Promise<void> => {};

function timeoutFel(modelName: string): Error {
  return Object.assign(
    new Error(`Invalid \`prisma.${modelName.toLowerCase()}.findMany()\` invocation:`),
    { code: "ETIMEDOUT", meta: { modelName }, clientVersion: "7.8.0" },
  );
}

test("felet som fällde vågen 04:40 räknas som transient", () => {
  // Regressionstestet för hela ändringen. Skulle den här sluta vara sann har
  // vi byggt en dämpare som inte dämpar det den byggdes för.
  assert.equal(isTransientDbError(timeoutFel("Watch")), true);
  assert.equal(isTransientDbError(timeoutFel("Company")), true);
});

test("Prismas anslutningskoder räknas som transienta", () => {
  for (const code of ["P1001", "P1002", "P1008", "P1017", "P2024"]) {
    assert.equal(
      isTransientDbError(Object.assign(new Error("nej"), { code })),
      true,
      `${code} borde vara transient`,
    );
  }
});

test("fel i frågan eller schemat görs aldrig om", () => {
  // P2002 (unik nyckel) och P2025 (raden finns inte) är svar, inte hack. Att
  // ställa dem igen ger samma svar tre gånger och fördröjer larmet.
  for (const code of ["P2002", "P2025", "P2003"]) {
    assert.equal(
      isTransientDbError(Object.assign(new Error("nej"), { code })),
      false,
      `${code} borde inte vara transient`,
    );
  }

  assert.equal(isTransientDbError(new Error("vanligt fel")), false);
  assert.equal(isTransientDbError("en sträng"), false);
  assert.equal(isTransientDbError(null), false);
});

test("transient kod inlindad i en cause hittas ändå", () => {
  // Drivrutinen lindar ofta originalet; letar vi bara på ytan missar vi det.
  const yttre = new Error("Invalid invocation", {
    cause: Object.assign(new Error("connect ETIMEDOUT"), { code: "ETIMEDOUT" }),
  });

  assert.equal(isTransientDbError(yttre), true);
});

test("cyklisk cause-kedja stoppar i stället för att snurra", () => {
  // Skulle en drivrutin någon gång peka ett fel på sig självt ska vakten
  // returnera, inte hänga funktionen tills maxDuration löper ut.
  const fel = new Error("cyklisk") as Error & { cause?: unknown };
  fel.cause = fel;

  assert.equal(isTransientDbError(fel), false);
});

test("ett transient fel görs om och andra försöket får leverera", async () => {
  let forsok = 0;

  const resultat = await withDbRetry(
    async () => {
      forsok += 1;

      if (forsok === 1) {
        throw timeoutFel("Watch");
      }

      return "kön claimad";
    },
    { sleep: utanVantan },
  );

  assert.equal(resultat, "kön claimad");
  assert.equal(forsok, 2);
});

test("ett permanent fel kastas direkt, utan omförsök", async () => {
  let forsok = 0;
  const permanent = Object.assign(new Error("unik nyckel"), { code: "P2002" });

  await assert.rejects(
    withDbRetry(
      async () => {
        forsok += 1;
        throw permanent;
      },
      { sleep: utanVantan },
    ),
    (error: unknown) => error === permanent,
  );

  // Ett är hela poängen: felet ska nå larmet lika snabbt som förut.
  assert.equal(forsok, 1);
});

test("antalet försök har ett tak och sista felet kastas vidare", async () => {
  let forsok = 0;

  await assert.rejects(
    withDbRetry(
      async () => {
        forsok += 1;
        throw timeoutFel("Company");
      },
      { attempts: 3, sleep: utanVantan },
    ),
    (error: unknown) => (error as { code?: string }).code === "ETIMEDOUT",
  );

  // Tre, inte fyra och inte i all oändlighet. En våg som aldrig ger upp är
  // en våg som aldrig larmar.
  assert.equal(forsok, 3);
});

test("väntan fördubblas mellan försöken", async () => {
  const vantor: number[] = [];

  await assert.rejects(
    withDbRetry(
      async () => {
        throw timeoutFel("Company");
      },
      {
        attempts: 4,
        baseDelayMs: 100,
        sleep: async (ms) => {
          vantor.push(ms);
        },
      },
    ),
  );

  // Tre försök som faller ger två väntor; det sista försöket väntar inte i
  // onödan innan det ger upp.
  assert.deepEqual(vantor, [100, 200, 400]);
});

test("sista försöket väntar inte innan det kastar", async () => {
  const vantor: number[] = [];

  await assert.rejects(
    withDbRetry(
      async () => {
        throw timeoutFel("Watch");
      },
      {
        attempts: 1,
        sleep: async (ms) => {
          vantor.push(ms);
        },
      },
    ),
  );

  assert.deepEqual(vantor, []);
});

function anslutningstimeout(): Error {
  return Object.assign(
    new Error("Connection terminated due to connection timeout", {
      cause: new Error("Connection terminated unexpectedly"),
    }),
    { clientVersion: "7.8.0" },
  );
}

test("pg:s anslutningsfel utan kod räknas som transienta", () => {
  assert.equal(isTransientDbError(anslutningstimeout()), true);
  assert.equal(isTransientDbError(new Error("Connection terminated unexpectedly")), true);
  assert.equal(isTransientDbError(new Error("timeout exceeded when trying to connect")), true);
  // Inlindat av något annat lager hittas det ändå.
  assert.equal(
    isTransientDbError(new Error("Invalid invocation", { cause: anslutningstimeout() })),
    true,
  );
});

test("en fråga som nått servern görs inte om, och bara exakta meddelanden räknas", () => {
  // `Query read timeout`: frågan kan ha körts. Liknande text räcker inte.
  assert.equal(isTransientDbError(new Error("Query read timeout")), false);
  assert.equal(isTransientDbError(new Error("Connection terminated by admin command")), false);
});

test("morgonleveransens första fråga överlever en kall anslutning", async () => {
  let forsok = 0;

  const resultat = await withDbRetry(
    async () => {
      forsok += 1;

      if (forsok === 1) {
        throw anslutningstimeout();
      }

      return ["mottagare"];
    },
    { sleep: utanVantan, label: "test" },
  );

  assert.deepEqual(resultat, ["mottagare"]);
  assert.equal(forsok, 2);
});
