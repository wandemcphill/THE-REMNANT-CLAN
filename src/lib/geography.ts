export interface CountryOption {
  code: string;
  name: string;
  flag: string;
  regionGroup:
    | "Nigeria"
    | "United Kingdom"
    | "North America"
    | "Europe"
    | "Middle East"
    | "Africa"
    | "Rest of World";
  popularCities: string[];
}

export const COUNTRIES_AND_DIASPORA: CountryOption[] = [
  {
    code: "NG",
    name: "Nigeria",
    flag: "🇳🇬",
    regionGroup: "Nigeria",
    popularCities: [
      "Lagos",
      "Abuja (FCT)",
      "Ibadan (Oyo)",
      "Abeokuta (Ogun)",
      "Port Harcourt (Rivers)",
      "Akure (Ondo)",
      "Osogbo (Osun)",
      "Ilorin (Kwara)",
      "Benin City (Edo)",
      "Enugu",
      "Asaba / Warri (Delta)",
      "Kano",
    ],
  },
  {
    code: "GB",
    name: "United Kingdom",
    flag: "🇬🇧",
    regionGroup: "United Kingdom",
    popularCities: [
      "London",
      "Manchester",
      "Birmingham",
      "Leeds",
      "Glasgow",
      "Coventry",
      "Nottingham",
      "Liverpool",
    ],
  },
  {
    code: "CA",
    name: "Canada",
    flag: "🇨🇦",
    regionGroup: "North America",
    popularCities: [
      "Toronto (Ontario)",
      "Calgary (Alberta)",
      "Edmonton (Alberta)",
      "Brampton / Mississauga",
      "Ottawa",
      "Winnipeg",
      "Vancouver",
    ],
  },
  {
    code: "US",
    name: "United States",
    flag: "🇺🇸",
    regionGroup: "North America",
    popularCities: [
      "Houston (Texas)",
      "Dallas (Texas)",
      "Atlanta (Georgia)",
      "Maryland / DMV",
      "New York / New Jersey",
      "Chicago (Illinois)",
      "Los Angeles (California)",
    ],
  },
  {
    code: "IE",
    name: "Ireland",
    flag: "🇮🇪",
    regionGroup: "Europe",
    popularCities: ["Dublin", "Cork", "Galway", "Limerick"],
  },
  {
    code: "DE",
    name: "Germany",
    flag: "🇩🇪",
    regionGroup: "Europe",
    popularCities: ["Berlin", "Frankfurt", "Hamburg", "Munich"],
  },
  {
    code: "AE",
    name: "United Arab Emirates",
    flag: "🇦🇪",
    regionGroup: "Middle East",
    popularCities: ["Dubai", "Abu Dhabi", "Sharjah"],
  },
  {
    code: "GH",
    name: "Ghana",
    flag: "🇬🇭",
    regionGroup: "Africa",
    popularCities: ["Accra", "Kumasi", "Tema"],
  },
  {
    code: "ZA",
    name: "South Africa",
    flag: "🇿🇦",
    regionGroup: "Africa",
    popularCities: ["Johannesburg", "Cape Town", "Pretoria", "Durban"],
  },
  {
    code: "IT",
    name: "Italy",
    flag: "🇮🇹",
    regionGroup: "Europe",
    popularCities: ["Milan", "Rome", "Turin", "Bologna"],
  },
  {
    code: "FR",
    name: "France",
    flag: "🇫🇷",
    regionGroup: "Europe",
    popularCities: ["Paris", "Lyon", "Marseille"],
  },
  {
    code: "AU",
    name: "Australia",
    flag: "🇦🇺",
    regionGroup: "Rest of World",
    popularCities: ["Sydney", "Melbourne", "Brisbane", "Perth"],
  },
  {
    code: "QA",
    name: "Qatar",
    flag: "🇶🇦",
    regionGroup: "Middle East",
    popularCities: ["Doha"],
  },
  {
    code: "OTHER",
    name: "Other Country",
    flag: "🌍",
    regionGroup: "Rest of World",
    popularCities: [],
  },
];

export const NIGERIAN_STATES_OF_ORIGIN: string[] = [
  "Abia",
  "Adamawa",
  "Akwa Ibom",
  "Anambra",
  "Bauchi",
  "Bayelsa",
  "Benue",
  "Borno",
  "Cross River",
  "Delta",
  "Ebonyi",
  "Edo",
  "Ekiti",
  "Enugu",
  "FCT - Abuja",
  "Gombe",
  "Imo",
  "Jigawa",
  "Kaduna",
  "Kano",
  "Katsina",
  "Kebbi",
  "Kogi",
  "Kwara",
  "Lagos",
  "Nasarawa",
  "Niger",
  "Ogun",
  "Ondo",
  "Osun",
  "Oyo",
  "Plateau",
  "Rivers",
  "Sokoto",
  "Taraba",
  "Yobe",
  "Zamfara",
  "International / Non-Nigerian Heritage",
];

export function getCountryFlag(countryName: string | null | undefined): string {
  if (!countryName) return "🌍";
  const lower = countryName.trim().toLowerCase();
  const found = COUNTRIES_AND_DIASPORA.find(
    (c) =>
      c.name.toLowerCase() === lower ||
      (c.code === "GB" && (lower === "uk" || lower.includes("united kingdom"))) ||
      (c.code === "US" && (lower === "usa" || lower.includes("united states"))) ||
      (c.code === "AE" && (lower === "uae" || lower.includes("emirates")))
  );
  return found?.flag ?? "🌍";
}

export function normalizeCountryLabel(raw: string | null | undefined): string {
  if (!raw || !raw.trim()) return "Unspecified";
  const clean = raw.trim();
  const lower = clean.toLowerCase();
  if (lower === "uk" || lower === "u.k." || lower.includes("united kingdom") || lower === "england") {
    return "United Kingdom";
  }
  if (lower === "usa" || lower === "u.s.a." || lower === "us" || lower.includes("united states")) {
    return "United States";
  }
  if (lower === "uae" || lower.includes("emirates")) {
    return "United Arab Emirates";
  }
  if (lower === "naija" || lower === "nigeria") {
    return "Nigeria";
  }
  const exact = COUNTRIES_AND_DIASPORA.find(
    (c) => c.name.toLowerCase() === lower
  );
  return exact ? exact.name : clean;
}

export function hasCompletedCommunityProfile(profile: {
  display_name?: string | null;
  state_of_origin?: string | null;
  city?: string | null;
  country?: string | null;
} | null | undefined): boolean {
  if (!profile) return false;
  return Boolean(
    profile.display_name?.trim() &&
      profile.state_of_origin?.trim() &&
      profile.city?.trim() &&
      profile.country?.trim()
  );
}
