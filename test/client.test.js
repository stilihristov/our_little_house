import test from "node:test";
import assert from "node:assert/strict";
import { parsePlaces } from "../public/places.js";
import { visibleItems } from "../public/lists.js";

test("list filters keep favourites first and do not mutate the source order", () => {
  const items = [
    { room: "movies", ts: 3, fav: false, done: false },
    { room: "movies", ts: 2, fav: true, done: false },
    { room: "movies", ts: 1, fav: false, done: true },
    { room: "food", ts: 4, done: false },
  ];
  assert.deepEqual(
    visibleItems(items, "movies", "todo").map((i) => i.ts),
    [2, 3],
  );
  assert.deepEqual(visibleItems(items, "movies", "done"), [items[2]]);
  assert.deepEqual(visibleItems(items, "food", "all"), []);
  assert.equal(items[0].ts, 3);
});

test("CSV import keeps quoted commas and escaped quotes", () => {
  const csv = 'Title,URL\r\n"Park, ""West""","https://maps.example/@42.1,-3.9,14z"\r\nNo location,';
  assert.deepEqual(parsePlaces("list.csv", csv), {
    out: [{ text: 'Park, "West"', lat: 42.1, lng: -3.9 }],
    skipped: 1,
  });
});

test("GeoJSON coordinates use longitude first and missing values can fall back to a Maps URL", () => {
  const data = {
    features: [
      { properties: { name: "Museum" }, geometry: { coordinates: [23, 42] } },
      {
        properties: { Title: "Garden", url: "https://maps.example/!3d43.5!4d22.1" },
        geometry: { coordinates: [0, 0] },
      },
      null,
      { properties: { name: "Invalid" }, geometry: { coordinates: [null, 1] } },
    ],
  };
  assert.deepEqual(parsePlaces("places.json", JSON.stringify(data)), {
    out: [
      { text: "Museum", lat: 42, lng: 23 },
      { text: "Garden", lat: 43.5, lng: 22.1 },
    ],
    skipped: 2,
  });
  assert.equal(parsePlaces("bad.json", '{"features":42}').bad, true);
});
