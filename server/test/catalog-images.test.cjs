require("reflect-metadata");
const assert = require("node:assert/strict");
const test = require("node:test");
const { CatalogService } = require("../dist/catalog/catalog.service");

test("the public menu can omit inline pictures while keeping linked ones", async () => {
  const product = (id, image) => ({
    id, name: `Ролл ${id}`, image, available: true, posAvailable: true, kitItems: [], modifierGroups: [],
  });
  const categories = [{
    id: 1, slug: "rolly", title: "Роллы", image: "data:image/webp;base64,AAAA",
    products: [product(1, "data:image/webp;base64,BBBB"), product(2, "https://cdn.example/roll.webp")],
  }];
  const regions = { findOne: async () => ({ id: 1, slug: "osh", enabled: true, menuSourceRegionSlug: null }) };
  const catalog = new CatalogService(regions, { find: async () => structuredClone(categories) }, undefined, undefined);

  const full = await catalog.categories("osh");
  assert.equal(full[0].image, "data:image/webp;base64,AAAA");
  assert.equal(full[0].products[0].image, "data:image/webp;base64,BBBB");

  const light = await catalog.categories("osh", { omitInlineImages: true });
  assert.equal(light[0].image, "");
  assert.deepEqual(light[0].products.map((item) => item.image), ["", "https://cdn.example/roll.webp"]);
  assert.equal(light[0].products[1].name, "Ролл 2");
  assert.equal(light[0].products[1].available, true);
});
