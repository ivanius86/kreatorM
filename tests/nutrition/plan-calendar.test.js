const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("meal-plan calendar renders three flexible bands with every meal in its day", () => {
  const monday = new Date();
  monday.setHours(12, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const date = `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, "0")}-${String(monday.getDate()).padStart(2, "0")}`;
  const entries = [
    { id:"breakfast-1", recipeId:"recipe-1", plannedDate:date, mealType:"breakfast", servings:1 },
    { id:"breakfast-2", recipeId:"recipe-1", plannedDate:date, mealType:"breakfast", servings:1 },
    { id:"breakfast-3", recipeId:"recipe-1", plannedDate:date, mealType:"breakfast", servings:1 },
    { id:"snack-1", recipeId:"recipe-1", plannedDate:date, mealType:"snack", servings:1 }
  ];
  const recipe = { id:"recipe-1", name:"Jogurt i voće", servings:1 };
  const win = {
    localStorage:{ getItem:()=>"[]" }, MentorI18n:{ locale:"sr" },
    MentorNutritionComponents:{ t:(_, fallback)=>fallback, esc:(value)=>String(value), foodIcon:()=>"" },
    MentorNutritionInventoryFormUI:{ foodName:()=>"" },
    MentorNutritionIcons:{ icon:()=>"" },
    MentorMealPlanSelectors:{
      recipeNutrition:()=>({ known:{ energyKcal:true, protein:false }, values:{ energyKcal:250 } }),
      dailyGoals:()=>({ energyKcal:2000, protein:100 }),
      groupByDay:()=>Array.from({ length:7 }, (_, index)=>({ date:index ? "" : date, known:{ energyKcal:false, protein:false }, values:{} })),
      missingIngredients:()=>[]
    },
    MentorPlanningRepository:{ getMealPlanEntries:()=>entries, getMealPlanEntryById:(id)=>entries.find((entry)=>entry.id===id)||null, getRecipes:()=>[recipe], getRecipeFavoriteIds:()=>[] },
    MentorInventoryRepository:{ getAllocations:()=>[] },
    MentorInventoryService:{ getFood:()=>null },
    MentorIntakeService:{ getForMealPlanEntry:()=>null }
  };
  const context = vm.createContext({ window:win });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../../js/nutrition/tabs/plan-ishrane.js"), "utf8"), context);
  const html = win.MentorNutritionTabs.plan({ weekOffset:0, selectedDay:0, planDayTouched:true });
  assert.equal((html.match(/class="nutrition-plan-segment nutrition-plan-segment-/g) || []).length, 3);
  assert.equal((html.match(/data-plan-meal-segment="morning"/g) || []).length, 3);
  assert.equal((html.match(/data-plan-meal-segment="daytime"/g) || []).length, 1);
  assert.match(html, /data-plan-drop-segment="daytime" data-plan-drop-meal-type="lunch"/);
  assert.match(html, /data-meal-type="snack" data-plan-drop-meal-type="snack"/);
  assert.equal((html.match(/class="nutrition-plan-segment-day /g) || []).length, 21);
  assert.equal((html.match(/class="nutrition-plan-meal-remove"/g) || []).length, 0);
  assert.match(html, /class="nutrition-plan-meal-row"/);
  const selected = win.MentorNutritionTabs.plan({ weekOffset:0, selectedDay:0, planDayTouched:true, selectedMealPlanEntry:"breakfast-1" });
  assert.equal((selected.match(/class="nutrition-plan-meal-remove"/g) || []).length, 1);
  assert.match(selected, /data-action="meal-remove" data-id="breakfast-1"/);
  recipe.archivedAt = "2026-11-11T12:00:00.000Z";
  const archived = win.MentorNutritionTabs.plan({ weekOffset:0, selectedDay:0, planDayTouched:true, selectedMealPlanEntry:"breakfast-1" });
  assert.match(archived, /data-action="meal-select" data-id="breakfast-1"/);
  assert.doesNotMatch(archived, /data-plan-recipe-id="recipe-1"/);
  assert.match(archived, /nutrition-plan-meal-unknown/);
  win.MentorNutritionIcons.icon = name => `<svg data-icon="${name}"></svg>`;
  for (const [status, icon] of [["available", "circle-check"], ["missing", "circle-alert"], ["unknown", "circle-help"]]) {
    win.MentorPlanningService = { mealAvailability:() => ({ status, rows:[], total:1, available:0, missing:0 }) };
    const statusHtml = win.MentorNutritionTabs.plan({ weekOffset:0, selectedDay:0, planDayTouched:true });
    assert.match(statusHtml, new RegExp(`nutrition-plan-meal-${status}`));
    assert.match(statusHtml, new RegExp(`data-icon="${icon}"`));
    assert.match(statusHtml, /nutrition-plan-availability-icon" role="img" aria-label="/);
  }
});

test("default plan focus chooses the current meal, then the nearest future meal", () => {
  const win = { MentorNutritionComponents:{} };
  const context = vm.createContext({ window:win });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../../js/nutrition/tabs/plan-ishrane.js"), "utf8"), context);
  const entries = [
    { id:"breakfast", plannedDate:"2026-11-11", mealType:"breakfast" },
    { id:"lunch", plannedDate:"2026-11-11", mealType:"lunch" },
    { id:"snack", plannedDate:"2026-11-11", mealType:"snack" },
    { id:"dinner", plannedDate:"2026-11-12", mealType:"dinner" }
  ];
  const focus = win.MentorNutritionTabs.currentOrNextMeal;
  assert.equal(focus(entries, new Date(2026, 10, 11, 10, 0)).id, "breakfast");
  assert.equal(focus(entries, new Date(2026, 10, 11, 13, 0)).id, "lunch");
  assert.equal(focus(entries, new Date(2026, 10, 11, 16, 0)).id, "snack");
  assert.equal(focus(entries, new Date(2026, 10, 11, 19, 0)).id, "dinner");
  assert.equal(focus(entries, new Date(2026, 10, 13, 9, 0)), null);
});
