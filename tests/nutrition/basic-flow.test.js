const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const read = (file) => fs.readFileSync(path.join(__dirname, "../../", file), "utf8");

test("recipe from a food prefills only the ingredient and leaves its quantity for the user", () => {
  const win = { MentorNutritionComponents:{}, MentorPlanningRepository:{ getRecipeById:() => null }, MentorRecipeFilterService:{ normalizeMetadata:() => ({}) } };
  vm.runInNewContext(read("js/nutrition/components/planning-forms.js"), { window:win });
  const state = {};
  win.MentorNutritionPlanningForms.openRecipe(state, null, { foodId:"apple" });
  assert.equal(state.recipeForm.draft.ingredients[0].foodId, "apple");
  assert.equal(state.recipeForm.draft.ingredients[0].quantity, "");
  assert.equal(state.recipeForm.originalId, null);
});

test("archived recipes are absent from new meal choices while an existing meal keeps its recipe", () => {
  const win = {
    MentorNutritionComponents:{ t:(_key, fallback) => fallback, esc:String },
    MentorNutritionIcons:{ icon:() => "" },
    MentorPlanningRepository:{ getRecipes:() => [{ id:"active", name:"Active" }, { id:"archived", name:"Archived", archivedAt:"2026-11-11" }] }
  };
  vm.runInNewContext(read("js/nutrition/components/planning-forms.js"), { window:win });
  const state = { mealPlanForm:{ originalId:null, draft:{ recipeId:"archived", plannedDate:"2030-02-01", mealType:"lunch", servings:1 }, errors:[] } };
  assert.doesNotMatch(win.MentorNutritionPlanningForms.renderMeal(state), /value="archived"/);
  state.mealPlanForm.originalId = "existing-meal";
  assert.match(win.MentorNutritionPlanningForms.renderMeal(state), /value="archived" selected/);
});

test("recipe archive switch sits in the list header and delete is beside recipe actions", () => {
  const recipe = { id:"recipe-1", name:"Dinner", servings:1, mealType:"dinner", ingredients:[] };
  const esc = String;
  const win = {
    MentorNutritionComponents:{ esc, t:(_key,fallback) => fallback, panel:(title,body,cls) => `<section class="${cls}"><h2>${title}</h2>${body}</section>`, badge:String, foodIcon:() => "" },
    MentorNutritionIcons:{ icon:() => "" },
    MentorPlanningRepository:{ getRecipes:() => [recipe], getMealPlanEntries:() => [], getRecipeById:(id) => id === recipe.id ? recipe : null },
    MentorRecipeFilterService:{ normalize:() => ({}), matches:() => true, normalizeMetadata:() => ({ preparationMinutes:null }) },
    MentorRecipeProfileService:{ deriveRecipeProfile:() => ({ nutritionTags:[] }) },
    MentorNutritionInventoryFormUI:{ foodName:() => "" },
    MentorInventoryService:{ getFood:() => null, available:() => 0 },
    MentorInventoryRepository:{ getBatches:() => [] },
    MentorPlanningService:{ available:() => 0 },
    MentorMealPlanSelectors:{ recipeNutrition:() => ({ known:{}, values:{}, partialValues:{} }) },
    MentorRecipeFiltersView:{ render:() => '<div class="nutrition-recipe-filter-system"><input id="nutrition-recipe-search"></div>' }
  };
  vm.runInNewContext(read("js/nutrition/tabs/recepti.js"), { window:win, Date });
  const html = win.MentorNutritionTabs.recipes({ recipeArchiveOpen:false, selectedRecipe:recipe.id });
  assert.match(html, /data-panel="recipe-list"><div class="nutrition-panel-head"><h2>Recipe list<\/h2><button[^>]+data-action="recipe-archive-view"/);
  assert.match(html, /data-action="recipe-archive" data-id="recipe-1"[\s\S]*data-action="recipe-delete" data-id="recipe-1"/);
  const success = win.MentorNutritionTabs.recipes({ recipeArchiveOpen:false, selectedRecipe:recipe.id, notice:{ type:"success", text:"Saved successfully" } });
  assert.ok(success.startsWith('<div class="nutrition-recipe-filter-system"'));
  assert.doesNotMatch(success, /Saved successfully/);
  const failure = win.MentorNutritionTabs.recipes({ recipeArchiveOpen:false, selectedRecipe:recipe.id, notice:{ type:"error", text:"Save failed" } });
  assert.ok(failure.indexOf('id="nutrition-recipe-search"') < failure.indexOf("Save failed"));
  assert.match(failure, /role="alert">Save failed/);
});

test("a pending shopping purchase accepts one click and allows retry after a failed save", async () => {
  const source = read("js/nutrition/nutrition.js");
  const handler = source.slice(source.indexOf("  async function confirmShoppingItem(key)"), source.indexOf("  function inventoryErrorMessage(error)"));
  let finish, saves = 0, rejectNext = false;
  const context = {
    shoppingPurchasePending:false, state:{ shoppingDrafts:{} }, console:{ error:() => {} },
    shoppingRowsForWeek:() => [{ foodId:"apple", unit:"g" }], shoppingKey:() => "apple-g",
    shoppingDraft:() => ({ quantity:100, totalPrice:"", currency:"EUR" }),
    parseDecimal:Number, t:(_key, fallback) => fallback, refreshModal:() => {}, render:() => {},
    window:{ MentorInventoryService:{ getDefaultsForFood:() => ({ locationId:"fridge" }), saveBatch:() => {
      saves += 1;
      if (rejectNext) return Promise.reject(new Error("write failed"));
      return new Promise((resolve) => { finish = () => resolve({ id:"batch" }); });
    } } }
  };
  vm.createContext(context); vm.runInContext(handler, context);
  const first = context.confirmShoppingItem("apple-g");
  await context.confirmShoppingItem("apple-g");
  assert.equal(saves, 1);
  finish(); await first;
  assert.equal(context.shoppingPurchasePending, false);
  rejectNext = true; await context.confirmShoppingItem("apple-g");
  assert.equal(context.shoppingPurchasePending, false);
  rejectNext = false;
  const retry = context.confirmShoppingItem("apple-g"); finish(); await retry;
  assert.equal(saves, 3);
});
