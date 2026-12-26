import test from "node:test";
import assert from "node:assert/strict";
import { campfireView, controlCampfire, tapCampfire } from "../src/services/campfire.js";

test("未开始时点击不计数", () => {
  assert.equal(tapCampfire("a", "p1", 5), 0);
  assert.equal(campfireView("a").status, "idle");
});

test("单人点击限速", () => {
  controlCampfire("b", "open", { online: 1 });
  assert.equal(tapCampfire("b", "p1", 100, 1000), 12);
  assert.equal(tapCampfire("b", "p1", 100, 1000), 0);
  assert.equal(tapCampfire("b", "p1", 100, 2000), 8);
});

test("攒满自动升空，重新燃起后归零", () => {
  controlCampfire("c", "open", { online: 10 });
  controlCampfire("c", "set", { percent: 99 });
  assert.equal(campfireView("c").status, "gathering");
  for (let i = 0; i < 4; i++) tapCampfire("c", `p${i}`, 1);
  assert.equal(campfireView("c").status, "launched");
  assert.deepEqual(controlCampfire("c", "reset"), { status: "idle", percent: 0, taps: 0 });
});
