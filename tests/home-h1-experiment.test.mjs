import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const homeSource = fs.readFileSync(path.join(process.cwd(), "app/page.tsx"), "utf8");

test("H1.2: home orientation preserves booking, membership, events, and meditation while adding distinct public links to Academia and Productos", () => {
  // Hero CTAs preserved
  assert.match(homeSource, /href="\/sesiones"[\s\S]*Reservar sesión personal/);
  assert.match(homeSource, /href="\/membresia"[\s\S]*Ver membresía/);

  // Orientation block preserves primary paths and adds distinct public links
  const start = homeSource.indexOf('aria-labelledby="elige-acompanamiento"');
  const end = homeSource.indexOf('<MeditationSignup source="home"', start);
  assert.ok(start > 0 && end > start, "orientation section must precede MeditationSignup");
  const orientationBlock = homeSource.slice(start, end);

  assert.match(orientationBlock, /href="\/sesiones"[\s\S]*Ver sesiones disponibles/);
  assert.match(orientationBlock, /href="\/membresia"[\s\S]*Conocer la membresía/);
  assert.match(orientationBlock, /href="\/academia"[\s\S]*Explorar la Academia/);
  assert.match(orientationBlock, /href="\/productos"[\s\S]*Explorar productos y recursos/);
  assert.match(orientationBlock, /href="\/eventos"[\s\S]*Ver talleres y eventos grupales/);
  assert.match(orientationBlock, /https:\/\/wa\.me\/573151165921/);

  // Must never expose private or course-specific invite paths in home orientation
  assert.doesNotMatch(orientationBlock, /\/academia\/[^"]/);
  assert.doesNotMatch(orientationBlock, /visibility|private|privad/i);
});
