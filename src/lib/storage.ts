/**
 * Storage facade. PWA/browser -> IndexedDB (+localStorage mirror);
 * Capacitor app -> JSON files + image files in the app's data directory.
 */
import { isNative } from "./native";
import * as web from "./storage.web";
import * as native from "./storage.native";

export type { ThemePref } from "./storage.web";
export { isIdbAvailable } from "./storage.web";

const impl: typeof native = isNative ? native : web;

export const {
  loadGroups, saveGroup, deleteGroup,
  loadProfile, saveProfile, loadTheme, saveTheme,
  loadAllPersonalExpenses, loadPersonalExpensesByMonth, savePersonalExpense, deletePersonalExpense,
  loadPersonalBudgets, savePersonalBudget,
  loadPaymentMethods, savePaymentMethod, deletePaymentMethod,
  loadCategories, saveCategory, deleteCategory,
  loadLendings, saveLending, deleteLending,
} = impl;
