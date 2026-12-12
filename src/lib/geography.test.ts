import { describe, expect, it } from "vitest";
import {
  ALL_COUNTRIES,
  COUNTRIES_AND_DIASPORA,
  NATIONALITIES,
  NIGERIAN_STATES_OF_ORIGIN,
  getCitiesForCountry,
  getCountryFlag,
  normalizeCountryLabel,
  normalizeNationalityLabel,
} from "@/lib/geography";

describe("geography datasets and pick-list helpers", () => {
  it("provides comprehensive sovereign countries with non-empty city lists", () => {
    expect(ALL_COUNTRIES.length).toBeGreaterThanOrEqual(170);
    expect(COUNTRIES_AND_DIASPORA.every((c) => c.popularCities.length > 0)).toBe(
      true
    );
    expect(ALL_COUNTRIES.every((c) => c.popularCities.length > 0)).toBe(true);
    expect(ALL_COUNTRIES.some((c) => c.name === "Other Country")).toBe(false);
  });

  it("covers all Nigerian states and major hubs cleanly", () => {
    expect(NIGERIAN_STATES_OF_ORIGIN.length).toBe(38);
    const ngCities = getCitiesForCountry("Nigeria");
    expect(ngCities).toContain("Lagos");
    expect(ngCities).toContain("Abuja (FCT)");
    expect(ngCities).toContain("Ibadan (Oyo)");
    expect(ngCities).toContain("Port Harcourt (Rivers)");
    expect(ngCities).toContain("Enugu");
    expect(ngCities).toContain("Kano");
    expect(ngCities.length).toBeGreaterThanOrEqual(45);
  });

  it("normalizes common country and nationality aliases", () => {
    expect(normalizeCountryLabel("uk")).toBe("United Kingdom");
    expect(normalizeCountryLabel("USA")).toBe("United States");
    expect(normalizeCountryLabel("UAE")).toBe("United Arab Emirates");
    expect(normalizeCountryLabel("Naija")).toBe("Nigeria");
    expect(normalizeCountryLabel("Other Country")).toBe("Unspecified");

    expect(normalizeNationalityLabel("Nigeria")).toBe("Nigerian");
    expect(normalizeNationalityLabel("UK")).toBe("British");
    expect(normalizeNationalityLabel("Ghanaian")).toBe("Ghanaian");

    expect(getCountryFlag("Nigeria")).toBe("🇳🇬");
    expect(getCountryFlag("uk")).toBe("🇬🇧");
    expect(NATIONALITIES.length).toBe(ALL_COUNTRIES.length);
  });

  it("resolves city lists for diaspora countries and aliases", () => {
    expect(getCitiesForCountry("uk")).toContain("London");
    expect(getCitiesForCountry("USA")).toContain("Houston (Texas)");
    expect(getCitiesForCountry("Canada")).toContain("Toronto (Ontario)");
    expect(getCitiesForCountry("Ghana")).toContain("Accra");
  });
});
