(function () {
  "use strict";
  const C = window.MentorNutritionComponents;
  const t = (key, fallback, params) => C.t(`statistics.${key}`, fallback, params);
  const periods = ["day", "week", "month", "year"];
  const main = [["energyKcal","calories","kcal",0],["protein","protein","g",1],["carbohydrate","carbohydrates","g",1],["totalFat","fat","g",1],["fiber","fiber","g",1]];
  const dateKey = (date) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
  const number = (value, digits=0) => new Intl.NumberFormat(window.MentorI18n?.locale || undefined, { maximumFractionDigits:digits }).format(value);
  const today = () => dateKey(new Date());
  function range(period, selected) {
    const start = new Date(selected.getFullYear(), selected.getMonth(), selected.getDate(), 12), end = new Date(start);
    if (period === "week") { start.setDate(start.getDate() - (start.getDay()+6)%7); end.setTime(start.getTime()); end.setDate(end.getDate()+6); }
    else if (period === "month") { start.setDate(1); end.setFullYear(start.getFullYear(),start.getMonth()+1,0); }
    else if (period === "year") { start.setMonth(0,1); end.setFullYear(start.getFullYear(),11,31); }
    return { start:dateKey(start), end:dateKey(end) };
  }
  const value = (summary, code, unit, digits) => summary.known[code] ? `${number(summary.values[code],digits)} ${unit}` : t("unknown","No data");
  function microRows(summary, group) {
    const rows = summary.nutrients.filter((item) => item.group === group);
    return rows.length ? rows.map((item) => {
      const definition = window.MentorNutrientRepository.getByCode?.(item.code);
      const label = definition?.nameKey ? window.MentorI18n?.t?.(definition.nameKey,definition.defaultName) || definition.defaultName : item.code;
      return `<div class="nutrition-list-row"><strong>${C.esc(label)}</strong><span>${C.esc(item.complete ? `${number(item.amount,2)} ${item.unit}` : t("unknown","No data"))}</span></div>`;
    }).join("") : `<p class="nutrition-statistics-empty">${C.esc(t("unknown","No data"))}</p>`;
  }
  function plannedRows(dates) {
    const entries = window.MentorPlanningRepository.getMealPlanEntries().filter((entry) => entry.plannedDate >= dates.start && entry.plannedDate <= dates.end);
    const recipes = window.MentorPlanningRepository.getRecipes(), recipeMap = new Map(recipes.map((recipe) => [recipe.id,recipe]));
    const selectors = window.MentorMealPlanSelectors;
    const meals = entries.map((entry) => {
      const recipe = recipeMap.get(entry.recipeId), nutrition = selectors.recipeNutrition(recipe,entry.servings);
      return `<div class="nutrition-list-row"><div><strong>${C.esc(recipe?.name || t("missingRecipe","Recipe unavailable"))}</strong><span>${C.esc(entry.plannedDate)}</span></div><span>${C.esc(value(nutrition,"energyKcal","kcal",0))}</span></div>`;
    }).join("") || `<p class="nutrition-statistics-empty">${C.esc(t("noMeals","No planned meals for this period."))}</p>`;
    return { summary:selectors.aggregateEntries(entries,recipes), micronutrients:selectors.micronutrientSummary(entries,recipes), meals, entries };
  }
  function recordedRows(dates) {
    const intake = window.MentorIntakeService, entries = intake.getEntries({startDate:dates.start,endDate:dates.end});
    const summary = window.MentorIntakeSelectors.aggregate(entries), micronutrients = window.MentorIntakeSelectors.micronutrientSummary(entries);
    const meals = entries.map((entry) => {
      const nutrition = intake.nutritionForEntry(entry);
      return `<div class="nutrition-intake-row"><div><strong>${C.esc(entry.recipeName)}</strong><span>${C.esc(entry.eatenDate)} · ${C.esc(number(entry.servings,2))} ${C.esc(t("servings","servings"))}</span></div><strong>${C.esc(value(nutrition,"energyKcal","kcal",0))}</strong><div class="nutrition-intake-row-actions"><button type="button" class="nutrition-btn" data-action="intake-open" data-id="${C.esc(entry.mealPlanEntryId)}">${C.esc(t("editIntake","Edit"))}</button><button type="button" class="nutrition-btn nutrition-btn-danger" data-action="intake-remove" data-id="${C.esc(entry.mealPlanEntryId)}">${C.esc(t("removeIntake","Delete"))}</button></div></div>`;
    }).join("") || `<p class="nutrition-statistics-empty">${C.esc(t("noIntake","No recorded intake for this period."))}</p>`;
    return { summary,micronutrients,meals,entries };
  }
  function goalFor(date) {
    return window.MentorNutritionGoals?.goalsForDate(date).goals || window.MentorMealPlanSelectors.dailyGoals();
  }
  function datesInRange(dates) {
    const rows = [], day = new Date(`${dates.start}T12:00:00`);
    while (dateKey(day) <= dates.end) { rows.push(dateKey(day)); day.setDate(day.getDate()+1); }
    return rows;
  }
  // Prepared for future Creator goals integration; deliberately not rendered in Statistics.
  function goalComparison(period, dates, mode, summary, entries) {
    if (period !== "day" && period !== "week") return "";
    const days = datesInRange(dates), loggedDays = new Set(entries.map((entry) => mode === "recorded" ? entry.eatenDate : entry.plannedDate));
    const fullPeriod = mode === "plan" || days.every((day) => loggedDays.has(day));
    const rows = main.map(([code,key,unit,digits]) => {
      const target = days.reduce((sum,day) => sum + Number(goalFor(day)?.[code] || 0),0);
      const complete = entries.length > 0 && summary.known[code] && fullPeriod && target > 0;
      const amount = summary.known[code] ? summary.values[code] : summary.partialValues?.[code];
      const partial = !summary.known[code] && amount !== null && amount !== undefined;
      const label = t(key,key), amountLabel = amount === null || amount === undefined ? t("unknown","No data") : `${partial ? "≥ " : ""}${number(amount,digits)} ${unit}`;
      const percent = complete ? Math.round(amount / target * 100) : null;
      const width = percent === null ? 0 : Math.min(100,Math.max(0,percent));
      const reason = !entries.length ? t(mode === "recorded" ? "noIntakeShort" : "noPlanShort","No entries")
        : partial ? t("incompleteNutrition","Incomplete nutrition data")
        : !summary.known[code] ? t("unknown","No data")
        : !fullPeriod ? t("incompleteDays","Not every day has recorded intake") : "";
      return `<div class="nutrition-goal-row"><div><strong>${C.esc(label)}</strong><span>${C.esc(amountLabel)} / ${C.esc(target > 0 ? `${number(target,digits)} ${unit}` : t("unknown","No data"))}</span><b>${percent === null ? "—" : C.esc(`${percent}%`)}</b></div><div class="nutrition-progress-track" role="progressbar" aria-label="${C.esc(label)}" aria-valuemin="0" aria-valuemax="100" ${percent === null ? `aria-valuetext="${C.esc(reason)}"` : `aria-valuenow="${width}"`}><i style="width:${width}%"></i></div>${reason ? `<small>${C.esc(reason)}</small>` : ""}</div>`;
    }).join("");
    const week = period === "week" ? `<div class="nutrition-goal-week">${days.map((day) => {
      const dayEntries = entries.filter((entry) => (mode === "recorded" ? entry.eatenDate : entry.plannedDate) === day);
      const sum = mode === "recorded" ? window.MentorIntakeSelectors.aggregate(dayEntries) : window.MentorMealPlanSelectors.aggregateEntries(dayEntries,window.MentorPlanningRepository.getRecipes());
      const amount = sum.known.energyKcal ? `${number(sum.values.energyKcal)} kcal` : t("unknown","No data");
      const target = goalFor(day)?.energyKcal;
      return `<div class="nutrition-list-row"><strong>${C.esc(day)}</strong><span>${C.esc(dayEntries.length ? amount : t(mode === "recorded" ? "noIntakeShort" : "noPlanShort","No entries"))} / ${C.esc(target > 0 ? `${number(target)} kcal` : t("unknown","No data"))}</span></div>`;
    }).join("")}</div>` : "";
    return C.panel(t("goalComparison","Compared with daily goals"),`<p class="nutrition-statistics-empty">${C.esc(t(mode === "recorded" ? "recordedGoalNote" : "plannedGoalNote",""))}</p>${rows}${week}${mode === "recorded" && period === "week" ? `<p class="nutrition-statistics-empty">${C.esc(t("loggedDays","Recorded days: {{count}} of {{total}}",{count:loggedDays.size,total:days.length}))}</p>` : ""}`);
  }
  function goalForm(state) {
    const current = window.MentorNutritionGoals?.goalsForDate(today()) || { goals:window.MentorMealPlanSelectors.dailyGoals(), effectiveDate:null, customized:false };
    const draft = state.goalDraft || { effectiveDate:today(), goals:current.goals };
    const fields = main.map(([code,key,unit]) => `<label><span>${C.esc(t(key,key))} (${C.esc(unit)})</span><input type="number" inputmode="decimal" min="0.01" step="any" required data-goal-field="${code}" value="${C.esc(draft.goals?.[code] ?? "")}"></label>`).join("");
    const message = state.goalNotice ? `<p class="nutrition-notice nutrition-notice-${C.esc(state.goalNotice.type)}" role="status">${C.esc(state.goalNotice.text)}</p>` : "";
    return C.panel(t("goalSettings","Daily goals"),`<form data-goal-form class="nutrition-goal-form"><p class="nutrition-statistics-empty">${C.esc(t("goalDateHint","Changes apply from the selected date. Earlier dates keep their goals."))}</p><label><span>${C.esc(t("effectiveDate","Applies from"))}</span><input type="date" min="${today()}" required data-goal-date value="${C.esc(draft.effectiveDate)}"></label><div>${fields}</div><button class="nutrition-btn nutrition-btn-primary" type="submit" ${state.goalSaving ? "disabled" : ""}>${C.esc(t("saveGoals","Save goals"))}</button>${message}</form>`);
  }
  function statistics(state) {
    const period = periods.includes(state.period) ? state.period : "day";
    const selected = state.statisticsDate instanceof Date && Number.isFinite(state.statisticsDate.getTime()) ? state.statisticsDate : new Date();
    const mode = state.statisticsMode === "recorded" ? "recorded" : "plan";
    const dates = range(period,selected);
    const {summary,micronutrients,meals} = mode === "recorded" ? recordedRows(dates) : plannedRows(dates);
    const completeCount = main.filter(([code]) => summary.known[code]).length;
    const values = main.map(([code,key,unit,digits]) => C.summary(t(key,key),value(summary,code,unit,digits))).join("");
    const macroCodes = ["protein","carbohydrate","totalFat"];
    const macroEnergy = summary.known.protein && summary.known.carbohydrate && summary.known.totalFat ? summary.values.protein*4 + summary.values.carbohydrate*4 + summary.values.totalFat*9 : 0;
    const macros = macroEnergy > 0 ? macroCodes.map((code) => {
      const label = t(code === "totalFat" ? "fat" : code === "carbohydrate" ? "carbohydrates" : code,code);
      const calories = summary.values[code] * (code === "totalFat" ? 9 : 4);
      return `<div class="nutrition-list-row"><strong>${C.esc(label)}</strong><span>${C.esc(`${number(calories/macroEnergy*100)}%`)}</span></div>`;
    }).join("") : `<p class="nutrition-statistics-empty">${C.esc(t("unknown","No data"))}</p>`;
    return `<div class="nutrition-statistics-mode" role="group" aria-label="${C.esc(t("mode","Statistics source"))}">
      ${["plan","recorded"].map((key) => `<button type="button" data-action="statistics-mode" data-mode="${key}" class="${mode===key?"active":""}" aria-pressed="${mode===key}">${C.esc(t(`modes.${key}`,key))}</button>`).join("")}
    </div><div class="nutrition-periods" role="group" aria-label="${C.esc(t("period","Period"))}">
      ${periods.map((key) => `<button type="button" data-action="period" data-period="${key}" class="${period===key?"active":""}" aria-pressed="${period===key}">${C.esc(t(`periods.${key}`,key))}</button>`).join("")}
      <input type="date" data-statistics-date value="${dateKey(selected)}" aria-label="${C.esc(t("date","Statistics date"))}">
    </div>
    <p class="nutrition-statistics-note">${C.esc(t(mode==="recorded"?"recordedNotice":"plannedNotice",""))}</p>
    <div class="nutrition-dashboard-grid"><div>
      ${C.panel(t(mode==="recorded"?"recordedValues":"values","Nutrition values"),`<div class="nutrition-summary-grid nutrition-six">${values}</div>`)}
      ${C.panel(t("vitamins","Vitamins"),microRows(micronutrients,"vitamin"))}
      ${C.panel(t("minerals","Minerals"),microRows(micronutrients,"mineral"))}
    </div><aside>
      ${C.panel(t(mode==="recorded"?"recordedMacros":"macros","Macro share"),macros)}
      ${C.panel(t(mode==="recorded"?"recordedMeals":"meals","Meals"),meals)}
      ${C.panel(t("coverage","Data completeness"),`<p class="nutrition-statistics-empty">${C.esc(t("coverageValue","{{known}} of {{total}} main values are known.",{known:completeCount,total:main.length}))}</p>`)}
    </aside></div>`;
  }
  window.MentorNutritionTabs = window.MentorNutritionTabs || {};
  window.MentorNutritionTabs.statistics = statistics;
})();
