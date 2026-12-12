"use client";

import { useMemo } from "react";
import {
  ALL_COUNTRIES,
  BANK_AND_WALLET_OPTIONS,
  COUNTRIES_AND_DIASPORA,
  NATIONALITIES,
  WORLD_COUNTRIES_ALPHABETICAL,
  getCitiesForCountry,
  normalizeCountryLabel,
} from "@/lib/geography";

const FEATURED_CODES = new Set(COUNTRIES_AND_DIASPORA.map((c) => c.code));

export function CountrySelect({
  value,
  onChange,
  includeAllOption = false,
  allOptionLabel = "All countries",
  extraOptions = [],
  className = "trc-field",
  id,
  name,
  required = false,
  disabled = false,
  ariaLabel,
}: {
  value: string;
  onChange: (nextCountry: string) => void;
  includeAllOption?: boolean;
  allOptionLabel?: string;
  extraOptions?: string[];
  className?: string;
  id?: string;
  name?: string;
  required?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  const normalizedCurrent = useMemo(() => {
    if (!value) return "";
    const norm = normalizeCountryLabel(value);
    return norm === "Unspecified" ? value : norm;
  }, [value]);

  const legacyOptions = useMemo(() => {
    const known = new Set(ALL_COUNTRIES.map((c) => c.name));
    const extras = new Set<string>();
    if (normalizedCurrent && !known.has(normalizedCurrent)) {
      extras.add(normalizedCurrent);
    }
    for (const item of extraOptions) {
      const clean = item.trim();
      if (clean && !known.has(clean)) extras.add(clean);
    }
    return Array.from(extras);
  }, [normalizedCurrent, extraOptions]);

  const restCountries = useMemo(
    () => WORLD_COUNTRIES_ALPHABETICAL.filter((c) => !FEATURED_CODES.has(c.code)),
    []
  );

  return (
    <select
      id={id}
      name={name}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={className}
      required={required}
      disabled={disabled}
      aria-label={ariaLabel}
    >
      {includeAllOption ? (
        <option value="">{allOptionLabel}</option>
      ) : (
        <option value="">Select country...</option>
      )}
      {legacyOptions.map((legacy) => (
        <option key={`legacy-${legacy}`} value={legacy}>
          🌍 {legacy}
        </option>
      ))}
      <optgroup label="Popular Clan Regions">
        {COUNTRIES_AND_DIASPORA.map((c) => (
          <option key={c.code} value={c.name}>
            {c.flag} {c.name}
          </option>
        ))}
      </optgroup>
      <optgroup label="All Countries (A–Z)">
        {restCountries.map((c) => (
          <option key={c.code} value={c.name}>
            {c.flag} {c.name}
          </option>
        ))}
      </optgroup>
    </select>
  );
}

export function CitySelect({
  country,
  value,
  onChange,
  placeholder = "Select city / state...",
  className = "trc-field",
  id,
  name,
  required = false,
  disabled = false,
  ariaLabel,
}: {
  country: string;
  value: string;
  onChange: (nextCity: string) => void;
  placeholder?: string;
  className?: string;
  id?: string;
  name?: string;
  required?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  const cities = useMemo(() => getCitiesForCountry(country), [country]);
  const hasValueInList = useMemo(
    () => Boolean(value && cities.some((c) => c === value)),
    [cities, value]
  );

  return (
    <select
      id={id}
      name={name}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={className}
      required={required}
      disabled={disabled || !country}
      aria-label={ariaLabel}
    >
      <option value="">{country ? placeholder : "Select country first..."}</option>
      {value && !hasValueInList ? (
        <option value={value}>{value} (saved)</option>
      ) : null}
      {cities.map((city) => (
        <option key={city} value={city}>
          {city}
        </option>
      ))}
    </select>
  );
}

export function NationalitySelect({
  value,
  onChange,
  includeAllOption = false,
  allOptionLabel = "All nationalities",
  extraOptions = [],
  className = "trc-field",
  id,
  name,
  required = false,
  disabled = false,
  ariaLabel,
}: {
  value: string;
  onChange: (nextNationality: string) => void;
  includeAllOption?: boolean;
  allOptionLabel?: string;
  extraOptions?: string[];
  className?: string;
  id?: string;
  name?: string;
  required?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  const legacyOptions = useMemo(() => {
    const known = new Set(NATIONALITIES.map((n) => n.nationality));
    const extras = new Set<string>();
    if (value && !known.has(value)) extras.add(value);
    for (const item of extraOptions) {
      const clean = item.trim();
      if (clean && !known.has(clean)) extras.add(clean);
    }
    return Array.from(extras);
  }, [value, extraOptions]);

  return (
    <select
      id={id}
      name={name}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={className}
      required={required}
      disabled={disabled}
      aria-label={ariaLabel}
    >
      {includeAllOption ? (
        <option value="">{allOptionLabel}</option>
      ) : (
        <option value="">Select nationality...</option>
      )}
      {legacyOptions.map((legacy) => (
        <option key={`legacy-nat-${legacy}`} value={legacy}>
          🌍 {legacy}
        </option>
      ))}
      <optgroup label="Popular Nationalities">
        {NATIONALITIES.slice(0, COUNTRIES_AND_DIASPORA.length).map((n) => (
          <option key={n.code} value={n.nationality}>
            {n.flag} {n.nationality} ({n.countryName})
          </option>
        ))}
      </optgroup>
      <optgroup label="All Nationalities">
        {[...NATIONALITIES.slice(COUNTRIES_AND_DIASPORA.length)]
          .sort((a, b) => a.nationality.localeCompare(b.nationality))
          .map((n) => (
            <option key={n.code} value={n.nationality}>
              {n.flag} {n.nationality} ({n.countryName})
            </option>
          ))}
      </optgroup>
    </select>
  );
}

const OTHER_BANK_SENTINEL = "__OTHER_BANK__";

export function BankOrWalletSelect({
  value,
  onChange,
  className = "trc-field",
  required = false,
  id,
  ariaLabel,
}: {
  value: string;
  onChange: (nextBank: string) => void;
  className?: string;
  required?: boolean;
  id?: string;
  ariaLabel?: string;
}) {
  const isKnown = useMemo(
    () => BANK_AND_WALLET_OPTIONS.includes(value),
    [value]
  );
  const usingCustom = Boolean(value && !isKnown);

  return (
    <div className="space-y-2">
      <select
        id={id}
        value={isKnown ? value : value ? OTHER_BANK_SENTINEL : ""}
        onChange={(e) => {
          const picked = e.target.value;
          if (picked === OTHER_BANK_SENTINEL) {
            if (!value || isKnown) onChange("Other Bank");
          } else {
            onChange(picked);
          }
        }}
        className={className}
        required={required && !usingCustom}
        aria-label={ariaLabel}
      >
        <option value="">Select bank / payment wallet...</option>
        {BANK_AND_WALLET_OPTIONS.map((bank) => (
          <option key={bank} value={bank}>
            {bank}
          </option>
        ))}
        <option value={OTHER_BANK_SENTINEL}>Other bank or digital wallet...</option>
      </select>
      {usingCustom ? (
        <input
          type="text"
          value={value === "Other Bank" ? "" : value}
          onChange={(e) => onChange(e.target.value || "Other Bank")}
          placeholder="Specify bank or wallet name"
          required={required}
          className={className}
        />
      ) : null}
    </div>
  );
}
