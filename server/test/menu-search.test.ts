import assert from "node:assert/strict";
import test from "node:test";
import { editDistance, searchMenu, stemRussian, switchKeyboardLayout, transliterateLatin } from "../../app/lib/menu-search";

type Dish = { name: string; description?: string };
const menu: Array<{ title: string; products: Dish[] }> = [
  { title: "Роллы", products: [
    { name: "Ролл Калифорния эби", description: "сыр, лосось, креветка, кунжут, масага икра" },
    { name: "Ролл Унаги", description: "Сыр, огурец, угорь, соус унаги" },
    { name: "Филадельфия Микс", description: "сыр, огурец, сверху пласт лосося" },
    { name: "Сяке маки", description: "8 шт" },
    { name: "Чикен Криспи", description: "сыр, курица тушёная в соевом соусе" },
  ] },
  { title: "Темпура и запеченные роллы", products: [
    { name: "Ролл Темпура лосось", description: "Сыр, лист салат, лосось, панко, соус унаги" },
    { name: "Запечённая креветка", description: "крабовый замес, креветка, масаго" },
  ] },
  { title: "Суши и сашими", products: [
    { name: "Суши с лососем", description: "Лосось, рис" },
    { name: "Гункан с крабом" },
  ] },
  { title: "Сеты", products: [{ name: "Сет Мацури" }, { name: "Сет Чикен" }] },
  { title: "Хиты продаж", products: [{ name: "Ролл Унаги", description: "Сыр, огурец, угорь, соус унаги" }] },
  { title: "Напитки", products: [{ name: "Кока кола" }] },
];
const names = (query: string) => searchMenu(menu, query).map((dish) => dish.name);

test("finds dishes by exact name and puts the closest name first", () => {
  assert.equal(names("Филадельфия")[0], "Филадельфия Микс");
  assert.equal(names("сет мацури")[0], "Сет Мацури");
  assert.deepEqual(names("кола"), ["Кока кола"]);
});

test("accepts typos, word endings and ё", () => {
  assert.equal(names("филаделфия")[0], "Филадельфия Микс");
  assert.equal(names("калифорня")[0], "Ролл Калифорния эби");
  assert.ok(names("роллы").includes("Ролл Унаги"));
  assert.ok(names("запеченная").includes("Запечённая креветка"));
  assert.ok(names("лососем").includes("Суши с лососем"));
});

test("matches every word of the query anywhere in the dish", () => {
  assert.deepEqual(names("ролл угорь"), ["Ролл Унаги"]);
  assert.ok(names("креветка сыр").includes("Ролл Калифорния эби"));
  assert.deepEqual(names("суши краб"), ["Гункан с крабом"]);
});

test("understands the English keyboard layout and Latin spelling", () => {
  assert.equal(switchKeyboardLayout("hjkk"), "ролл");
  assert.equal(names("abkfltkmabz")[0], "Филадельфия Микс");
  assert.equal(names("philadelphia")[0], "Филадельфия Микс");
  assert.equal(names("unagi")[0], "Ролл Унаги");
  assert.equal(names("california")[0], "Ролл Калифорния эби");
  assert.equal(transliterateLatin("ebi"), "эби");
});

test("searches section names and lists a dish from several sections once", () => {
  assert.ok(names("сеты").includes("Сет Мацури"));
  assert.ok(names("темпура").includes("Ролл Темпура лосось"));
  assert.equal(names("унаги").filter((name) => name === "Ролл Унаги").length, 1);
});

test("does not return unrelated dishes", () => {
  assert.deepEqual(names("пицца"), []);
  assert.deepEqual(names("   "), []);
  assert.deepEqual(names("ко"), ["Кока кола"]);
});

test("stemming and distance helpers stay conservative", () => {
  assert.equal(stemRussian("роллы"), "ролл");
  assert.equal(stemRussian("сет"), "сет");
  assert.equal(editDistance("лосось", "лосось", 1), 0);
  assert.equal(editDistance("лсоось", "лосось", 1), 1);
  assert.ok(editDistance("кола", "краб", 1) > 1);
});
