import assert from "node:assert/strict";
import test from "node:test";
import { sortByName } from "./catalog-view.ts";

test("ordena nombres en español en ambos sentidos sin modificar la lista original", () => {
  const items = [{ name: "Ñu" }, { name: "Ácido" }, { name: "Nuez" }, { name: "Azul" }];
  assert.deepEqual(sortByName(items, "asc").map((item) => item.name), ["Ácido", "Azul", "Nuez", "Ñu"]);
  assert.deepEqual(sortByName(items, "desc").map((item) => item.name), ["Ñu", "Nuez", "Azul", "Ácido"]);
  assert.deepEqual(items.map((item) => item.name), ["Ñu", "Ácido", "Nuez", "Azul"]);
});
