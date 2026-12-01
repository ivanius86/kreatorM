(function () {
  "use strict";
  const CODES = ["energyKcal", "protein", "carbohydrate", "totalFat", "fiber"];
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const dateKey = (date) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
  function validDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10) === value;
  }
  function validGoals(goals) {
    return goals && typeof goals === "object" && CODES.every((code) =>
      goals[code] !== null && goals[code] !== "" && Number.isFinite(Number(goals[code])) && Number(goals[code]) > 0);
  }
  function history() {
    const rows = window.MentorInventoryRepository.read().nutritionGoalHistory;
    return Array.isArray(rows) ? clone(rows) : [];
  }
  function goalsForDate(date, rows = history()) {
    const effective = rows.filter((row) => row.effectiveDate <= date).sort((a,b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];
    return effective ? { goals:clone(effective.goals), effectiveDate:effective.effectiveDate, customized:!effective.baseline }
      : { goals:clone(window.MentorMealPlanSelectors.dailyGoals()), effectiveDate:null, customized:false };
  }
  function saveGoals(goals, effectiveDate) {
    if (!validDate(effectiveDate) || effectiveDate < dateKey(new Date()) || !validGoals(goals)) {
      const error = new Error("NUTRITION_GOALS_INVALID"); error.code = error.message; throw error;
    }
    const values = Object.fromEntries(CODES.map((code) => [code, Number(goals[code])]));
    return window.MentorInventoryRepository.mutate((envelope) => {
      if (effectiveDate < dateKey(new Date())) {
        const error = new Error("NUTRITION_GOALS_INVALID"); error.code = error.message; throw error;
      }
      const rows = Array.isArray(envelope.nutritionGoalHistory) ? envelope.nutritionGoalHistory : [];
      const stamp = new Date().toISOString();
      if (!rows.length) {
        const baseline = window.MentorMealPlanSelectors.dailyGoals();
        if (!validGoals(baseline)) throw new Error("NUTRITION_GOALS_BASELINE_UNAVAILABLE");
        rows.push({ id:"nutrition_goal_baseline", effectiveDate:"0001-01-01", goals:clone(baseline), baseline:true, createdAt:stamp, updatedAt:stamp });
      }
      const index = rows.findIndex((row) => row.effectiveDate === effectiveDate);
      const previous = rows[index];
      const record = { id:previous?.id || window.MentorNutritionId.create("nutrition_goal"), effectiveDate, goals:values,
        createdAt:previous?.createdAt || stamp, updatedAt:stamp };
      if (index >= 0) rows[index] = record; else rows.push(record);
      envelope.nutritionGoalHistory = rows;
      return record;
    });
  }
  window.MentorNutritionGoals = Object.freeze({ CODES, validDate, validGoals, history, goalsForDate, saveGoals });
})();
