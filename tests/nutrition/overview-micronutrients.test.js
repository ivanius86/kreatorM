const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function renderOverview(entries, micronutrients, dailySummary = { known:{}, values:{} }, goalLookup = null) {
  const date = new Date(2026, 10, 11);
  const recipe = { id:"recipe-1", name:"Soup", ingredients:[], servings:1 };
  const context = { Intl, Date, Map };
  context.window = context;
  context.MentorNutritionComponents = {
    t:(_key, fallback, params = {}) => String(fallback).replace(/{{(\w+)}}/g, (_match, key) => params[key] ?? ""),
    esc:(value) => String(value ?? ""),
    foodIcon:() => ""
  };
  context.MentorNutritionIcons = { icon:() => "" };
  context.MentorI18n = { locale:"en", t:(_key, fallback) => fallback };
  context.MentorInventoryRepository = { getBatches:() => [] };
  context.MentorInventoryService = { statusForBatch:() => "available" };
  context.MentorPlanningRepository = { getMealPlanEntries:() => entries, getRecipes:() => [recipe] };
  context.MentorNutrientRepository = { getByCode:(code) => ({ code, nameKey:`nutrition.nutrients.${code}`, defaultName:code === "vitaminC" ? "Vitamin C" : "Iron" }) };
  context.MentorMealPlanSelectors = {
    aggregateEntries:() => dailySummary,
    micronutrientSummary:() => micronutrients,
    dailyGoals:() => ({ energyKcal:2000, protein:50, carbohydrate:260, totalFat:70, fiber:30 })
  };
  if (goalLookup) context.MentorNutritionGoals = { goalsForDate:goalLookup };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../../js/nutrition/tabs/pregled.js"), "utf8"), context);
  return context.MentorNutritionTabs.overview({ date });
}

test("overview shows partial macro values and a daily micronutrient verdict without changing the layout", () => {
  const html = renderOverview([{ id:"meal-1", recipeId:"recipe-1", plannedDate:"2026-11-11", servings:1, mealType:"lunch" }], {
    status:"unknown", evaluatedCount:1, totalCount:2,
    nutrients:[
      { code:"vitaminC", group:"vitamin", amount:12, partialAmount:12, dailyReference:80, complete:true },
      { code:"iron", group:"mineral", amount:null, partialAmount:4.5, dailyReference:14, complete:false }
    ]
  }, {
    known:{ energyKcal:false, protein:false, carbohydrate:false, totalFat:false, fiber:false },
    values:{ energyKcal:null, protein:null, carbohydrate:null, totalFat:null, fiber:null },
    partialValues:{ energyKcal:120, protein:10, carbohydrate:15, totalFat:3, fiber:2 }
  });
  assert.match(html, /≥ 120 \/ 2,000 kcal/);
  assert.match(html, /≥ 10 \/ 50 g/);
  assert.match(html, /≥ 15 \/ 260 g/);
  assert.match(html, /≥ 3 \/ 70 g/);
  assert.match(html, /≥ 2 \/ 30 g/);
  assert.match(html, /Ne zadovoljava/);
  assert.doesNotMatch(html, /nutrition-overview-micro-details/);
  assert.doesNotMatch(html, /Planirani nutritivni sastav/);
});

test("overview compares the selected date with its effective goal", () => {
  let selectedDate;
  const html = renderOverview([{ id:"meal-1", recipeId:"recipe-1", plannedDate:"2026-11-11", servings:1, mealType:"lunch" }],
    { nutrients:[] }, { known:{energyKcal:true}, values:{energyKcal:400}, partialValues:{} },
    (date) => { selectedDate = date; return { goals:{energyKcal:2400,protein:80,carbohydrate:260,totalFat:70,fiber:30} }; });
  assert.equal(selectedDate,"2026-11-11");
  assert.match(html,/400 \/ 2,400 kcal/);
});

test("overview marks vitamin and mineral reference as met only when all values reach their targets", () => {
  const html = renderOverview([{ id:"meal-1", recipeId:"recipe-1", plannedDate:"2026-11-11", servings:1, mealType:"lunch" }], {
    status:"unknown", evaluatedCount:0, totalCount:1,
    nutrients:[{ code:"iron", group:"mineral", amount:null, partialAmount:15, dailyReference:14, complete:false }]
  });
  assert.match(html, /Zadovoljava/);
  assert.doesNotMatch(html, /nutrition-overview-micro-details/);
});

test("overview leaves the micronutrient card empty without planned meals", () => {
  const html = renderOverview([], { status:"unknown", evaluatedCount:0, totalCount:1, nutrients:[] });
  assert.match(html, /Vitamini \/ minerali[\s\S]*?Nema podataka/);
  assert.doesNotMatch(html, /nutrition-overview-micro-details/);
});
