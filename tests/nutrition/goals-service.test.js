"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("queued goal save rechecks the effective date when the transaction commits", async () => {
  class ClockDate extends Date {
    static current = "2026-11-11";
    constructor(...args) { super(...(args.length ? args : [`${ClockDate.current}T12:00:00Z`])); }
  }
  const envelope = { nutritionGoalHistory:[] };
  let commit;
  const win = {
    MentorMealPlanSelectors:{ dailyGoals:() => ({ energyKcal:2000, protein:50, carbohydrate:260, totalFat:70, fiber:30 }) },
    MentorNutritionId:{ create:() => "goal-1" },
    MentorInventoryRepository:{ read:() => envelope, mutate:(callback) => new Promise((resolve,reject) => {
      commit = () => { try { resolve(callback(envelope)); } catch (error) { reject(error); } };
    }) }
  };
  const source = fs.readFileSync(path.join(__dirname,"../../js/nutrition/services/goals.service.js"),"utf8");
  vm.runInNewContext(source,{ window:win, Date:ClockDate });
  const write = win.MentorNutritionGoals.saveGoals({ energyKcal:2200, protein:80, carbohydrate:260, totalFat:70, fiber:30 },"2026-11-11");
  ClockDate.current = "2026-11-12";
  commit();
  await assert.rejects(write,/NUTRITION_GOALS_INVALID/);
  assert.deepEqual(envelope.nutritionGoalHistory,[]);
});
