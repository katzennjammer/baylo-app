/**
 * Offline checks: the photo's "perishable" guess must agree with its category.
 *
 *   npm run -s verify:perishable
 *
 * Exits 1 if any check fails.
 */
import type { IdentifyResult } from "../src/api/post";
import { initialState, reduce } from "../src/post/state";

let failures = 0;
function check(name: string, cond: boolean, detail?: unknown) {
  if (cond) console.log(`  ok   ${name}`);
  else {
    failures++;
    console.log(`  FAIL ${name}`, detail ?? "");
  }
}

const guess = (category: IdentifyResult["category"], name: string): IdentifyResult => ({
  name, category, condition: "GOOD", tags: [], perishable: true, quantity: 3, unit: "PCS",
});

const start = initialState();

const bag = reduce(start, { type: "detect/done", result: guess("BAGS", "Kids colorblock school backpack") });
check("a bag guessed perishable stays Standard", !bag.isPerishable && bag.quantity === "", bag);

const food = reduce(start, { type: "detect/done", result: guess("FOOD", "Calamansi") });
check("food guessed perishable is prefilled", food.isPerishable && food.perishablePrefilled === true && food.quantity === "3");

const moved = reduce(food, { type: "field/category", value: "BAGS" });
check("a prefilled perishable goes Standard when the category moves to Bags", !moved.isPerishable && moved.quantity === "");

const chosen = reduce(reduce(start, { type: "item-type/set", perishable: true }), { type: "field/category", value: "BAGS" });
check("a perishable the person chose stays perishable", chosen.isPerishable);

const corrected = reduce(food, { type: "detect/correct", category: "TOYS", title: "Toy" });
check("correcting detection to Toys drops the prefilled perishable", !corrected.isPerishable);

const restored = reduce(start, { type: "restore", state: { ...start, category: "BAGS", isPerishable: true, perishablePrefilled: true, quantity: "2" } });
check("an old draft with a perishable bag is put right", !restored.isPerishable);

if (failures) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall perishable checks passed");
