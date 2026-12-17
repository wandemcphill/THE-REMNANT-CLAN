/**
 * Maintainable location hierarchy: Country > State/Region > City/LGA > Locality/Neighbourhood.
 * This file is the seed source of truth; the live hierarchy is the connections_geo_places table, which the
 * admin geo desk can extend. Coordinates are approximate centroids (used for radius search; members' exact
 * coordinates are never stored — profiles keep ~2 km grid cells only).
 */

type Loc = [name: string, lat: number, lng: number];
interface CityDef { name: string; lat: number; lng: number; localities?: Loc[] }
interface RegionDef { name: string; lat: number; lng: number; cities?: CityDef[] }
interface CountryDef { code: string; name: string; lat: number; lng: number; regions: RegionDef[] }

const c = (name: string, lat: number, lng: number, localities?: Loc[]): CityDef => ({ name, lat, lng, localities });
const r = (name: string, lat: number, lng: number, cities: CityDef[] = []): RegionDef => ({ name, lat, lng, cities });

const LAGOS: CityDef[] = [
  c("Agege", 6.6177, 3.3197, [["Agege Town", 6.6177, 3.3197], ["Orile Agege", 6.6358, 3.3066]]),
  c("Ajeromi-Ifelodun", 6.4667, 3.3333, [["Ajegunle", 6.4667, 3.3333]]),
  c("Alimosho", 6.6122, 3.2587, [["Egbeda", 6.5964, 3.2873], ["Ipaja", 6.6189, 3.2713], ["Idimu", 6.5886, 3.2623], ["Igando", 6.5547, 3.2349]]),
  c("Amuwo-Odofin", 6.4637, 3.2955, [["Festac Town", 6.4660, 3.2830], ["Mile 2", 6.4647, 3.3109]]),
  c("Apapa", 6.4489, 3.3598, [["Apapa GRA", 6.4476, 3.3611]]),
  c("Badagry", 6.4152, 2.8812, [["Badagry Town", 6.4152, 2.8812]]),
  c("Epe", 6.5841, 3.9833, [["Epe Town", 6.5841, 3.9833]]),
  c("Eti-Osa", 6.4474, 3.5475, [["Ajah", 6.4698, 3.5852], ["Lekki Phase 1", 6.4478, 3.4723], ["Victoria Island", 6.4281, 3.4219], ["Ikoyi", 6.4549, 3.4343], ["Chevron", 6.4416, 3.5338], ["Sangotedo", 6.4731, 3.6243]]),
  c("Ibeju-Lekki", 6.4667, 3.9167, [["Lakowe", 6.4739, 3.6959], ["Akodo", 6.4510, 3.8550], ["Ibeju-Lekki Town", 6.4667, 3.9167]]),
  c("Ifako-Ijaiye", 6.6657, 3.2897, [["Ifako", 6.6657, 3.2897], ["Ogba", 6.6300, 3.3500]]),
  c("Ikeja", 6.6018, 3.3515, [["Maryland", 6.5667, 3.3667], ["Allen Avenue", 6.6150, 3.3560], ["Ikeja GRA", 6.5959, 3.3482], ["Opebi", 6.5965, 3.3590]]),
  c("Ikorodu", 6.6194, 3.5105, [["Ikorodu Town", 6.6194, 3.5105], ["Igbogbo", 6.6410, 3.5290], ["Majidun", 6.6020, 3.5240], ["Ijede", 6.5906, 3.5917]]),
  c("Kosofe", 6.5896, 3.3970, [["Magodo", 6.6180, 3.3860], ["Ketu", 6.5980, 3.3880], ["Ojota", 6.5896, 3.3790], ["Gbagada", 6.5547, 3.3911]]),
  c("Lagos Island", 6.4541, 3.3947, [["Marina", 6.4500, 3.3900], ["Obalende", 6.4500, 3.4100]]),
  c("Lagos Mainland", 6.5020, 3.3784, [["Yaba", 6.5095, 3.3711], ["Ebute Metta", 6.4958, 3.3792]]),
  c("Mushin", 6.5290, 3.3560, [["Mushin Town", 6.5290, 3.3560], ["Idi-Oro", 6.5440, 3.3490]]),
  c("Ojo", 6.4667, 3.1833, [["Ojo Town", 6.4667, 3.1833], ["Alaba", 6.4780, 3.2000]]),
  c("Oshodi-Isolo", 6.5570, 3.3490, [["Oshodi", 6.5570, 3.3490], ["Ilupeju", 6.5540, 3.3530], ["Isolo", 6.5300, 3.3200]]),
  c("Shomolu", 6.5388, 3.3849, [["Bariga", 6.5333, 3.3911], ["Palmgrove", 6.5530, 3.3640], ["Onipanu", 6.5420, 3.3720]]),
  c("Surulere", 6.5005, 3.3573, [["Ojuelegba", 6.5060, 3.3620], ["Adeniran Ogunsanya", 6.4960, 3.3590], ["Aguda", 6.4900, 3.3510], ["Ijeshatedo", 6.5047, 3.3400]]),
];

const LONDON: CityDef[] = ([
  ["Barking and Dagenham", 51.5607, 0.1557], ["Barnet", 51.6252, -0.1517], ["Bexley", 51.4549, 0.1505], ["Brent", 51.5588, -0.2817],
  ["Bromley", 51.4039, 0.0198], ["Camden", 51.5290, -0.1255], ["Croydon", 51.3714, -0.0977], ["Ealing", 51.5130, -0.3089],
  ["Enfield", 51.6538, -0.0799], ["Greenwich", 51.4892, 0.0648], ["Hackney", 51.5450, -0.0553], ["Hammersmith and Fulham", 51.4927, -0.2339],
  ["Haringey", 51.5906, -0.1110], ["Harrow", 51.5898, -0.3346], ["Havering", 51.5779, 0.2121], ["Hillingdon", 51.5441, -0.4760],
  ["Hounslow", 51.4746, -0.3680], ["Islington", 51.5416, -0.1022], ["Kensington and Chelsea", 51.4991, -0.1938], ["Kingston upon Thames", 51.4085, -0.3064],
  ["Lambeth", 51.4571, -0.1231], ["Lewisham", 51.4452, -0.0209], ["Merton", 51.4098, -0.1949], ["Newham", 51.5077, 0.0469],
  ["Redbridge", 51.5590, 0.0741], ["Richmond upon Thames", 51.4479, -0.3260], ["Southwark", 51.5035, -0.0804], ["Sutton", 51.3618, -0.1945],
  ["Tower Hamlets", 51.5099, -0.0059], ["Waltham Forest", 51.5908, -0.0134], ["Wandsworth", 51.4567, -0.1910], ["Westminster", 51.4975, -0.1357],
] as Array<[string, number, number]>).map(([n, la, lo]) => c(n, la, lo));

const NG_STATES: Array<[string, number, number, string]> = [
  ["Abia", 5.5249, 7.4946, "Umuahia"], ["Adamawa", 9.2035, 12.4954, "Yola"], ["Akwa Ibom", 5.0377, 7.9128, "Uyo"],
  ["Anambra", 6.2104, 7.0741, "Awka"], ["Bauchi", 10.3158, 9.8442, "Bauchi"], ["Bayelsa", 4.9267, 6.2676, "Yenagoa"],
  ["Benue", 7.7337, 8.5214, "Makurdi"], ["Borno", 11.8333, 13.15, "Maiduguri"], ["Cross River", 4.9757, 8.3417, "Calabar"],
  ["Delta", 6.1983, 6.7333, "Asaba"], ["Ebonyi", 6.3249, 8.1137, "Abakaliki"], ["Edo", 6.335, 5.6037, "Benin City"],
  ["Ekiti", 7.6211, 5.2214, "Ado-Ekiti"], ["Enugu", 6.4584, 7.5464, "Enugu"], ["Federal Capital Territory", 9.0765, 7.3986, "Abuja"],
  ["Gombe", 10.2897, 11.1673, "Gombe"], ["Imo", 5.4836, 7.0333, "Owerri"], ["Jigawa", 11.7561, 9.3389, "Dutse"],
  ["Kaduna", 10.5105, 7.4165, "Kaduna"], ["Kano", 12.0022, 8.5919, "Kano"], ["Katsina", 12.9908, 7.6018, "Katsina"],
  ["Kebbi", 12.4539, 4.1975, "Birnin Kebbi"], ["Kogi", 7.8023, 6.7333, "Lokoja"], ["Kwara", 8.4966, 4.5421, "Ilorin"],
  ["Nasarawa", 8.4939, 8.5153, "Lafia"], ["Niger", 9.6139, 6.5569, "Minna"], ["Ogun", 7.1475, 3.3619, "Abeokuta"],
  ["Ondo", 7.2526, 5.1931, "Akure"], ["Osun", 7.7827, 4.5418, "Osogbo"], ["Oyo", 7.3775, 3.947, "Ibadan"],
  ["Plateau", 9.8965, 8.8583, "Jos"], ["Rivers", 4.8156, 7.0498, "Port Harcourt"], ["Sokoto", 13.0059, 5.2476, "Sokoto"],
  ["Taraba", 8.8937, 11.3596, "Jalingo"], ["Yobe", 11.7469, 11.9608, "Damaturu"], ["Zamfara", 12.1704, 6.6641, "Gusau"],
];

const NG_EXTRA_CITIES: Record<string, CityDef[]> = {
  "Federal Capital Territory": [
    c("Abuja Municipal", 9.0765, 7.3986, [["Wuse 2", 9.0765, 7.4698], ["Maitama", 9.0833, 7.4936], ["Garki", 9.0345, 7.4890], ["Gwarinpa", 9.1100, 7.4000], ["Asokoro", 9.0386, 7.5254]]),
    c("Bwari", 9.2833, 7.3833), c("Gwagwalada", 8.9420, 7.0830), c("Kuje", 8.8790, 7.2290),
  ],
  Rivers: [c("Obio-Akpor", 4.8700, 7.0100, [["GRA Phase 2", 4.8240, 7.0210], ["Rumuokoro", 4.8800, 7.0200]]), c("Eleme", 4.7900, 7.1200)],
  Oyo: [c("Ibadan North", 7.4100, 3.9100, [["Bodija", 7.4260, 3.9070], ["Agodi", 7.4050, 3.9020]]), c("Ogbomosho", 8.1330, 4.2400)],
  Kano: [c("Nasarawa (Kano)", 12.0000, 8.5600), c("Fagge", 12.0000, 8.5200)],
  Enugu: [c("Nsukka", 6.8567, 7.3958), c("Enugu North", 6.4600, 7.5300)],
  Delta: [c("Warri", 5.5167, 5.75), c("Asaba", 6.1983, 6.7333)],
  Edo: [c("Benin City", 6.335, 5.6037), c("Ekpoma", 6.7400, 6.1400)],
  Ogun: [c("Abeokuta South", 7.1500, 3.3500), c("Sagamu", 6.8400, 3.6500), c("Ijebu-Ode", 6.8200, 3.9200)],
  Kaduna: [c("Zaria", 11.0855, 7.7199), c("Kaduna North", 10.5500, 7.4400)],
};

const nigeria: CountryDef = {
  code: "NG", name: "Nigeria", lat: 9.082, lng: 8.6753,
  regions: [
    r("Lagos", 6.5244, 3.3792, LAGOS),
    ...NG_STATES.map(([n, la, lo, cap]) => r(n, la, lo, NG_EXTRA_CITIES[n] ?? [c(cap, la, lo)])),
  ],
};

const uk: CountryDef = {
  code: "GB", name: "United Kingdom", lat: 54.0, lng: -2.0,
  regions: [
    r("Greater London", 51.5074, -0.1278, LONDON),
    r("West Midlands", 52.4862, -1.8904, [c("Birmingham", 52.4862, -1.8904, [["Handsworth", 52.5090, -1.9290], ["Edgbaston", 52.4570, -1.9200]]), c("Coventry", 52.4068, -1.5197), c("Wolverhampton", 52.5870, -2.1288)]),
    r("North West England", 53.4808, -2.2426, [c("Manchester", 53.4808, -2.2426, [["Moss Side", 53.4570, -2.2420], ["Salford Quays", 53.4720, -2.2980]]), c("Liverpool", 53.4084, -2.9916), c("Bolton", 53.5785, -2.4299)]),
    r("Yorkshire and the Humber", 53.8008, -1.5491, [c("Leeds", 53.8008, -1.5491), c("Sheffield", 53.3811, -1.4701), c("Hull", 53.7676, -0.3274)]),
    r("East Midlands", 52.9548, -1.1581, [c("Nottingham", 52.9548, -1.1581), c("Leicester", 52.6369, -1.1398), c("Derby", 52.9225, -1.4746)]),
    r("South East England", 51.2787, 1.0770, [c("Reading", 51.4543, -0.9781), c("Milton Keynes", 52.0406, -0.7594), c("Brighton", 50.8225, -0.1372), c("Slough", 51.5105, -0.5950)]),
    r("South West England", 51.4545, -2.5879, [c("Bristol", 51.4545, -2.5879), c("Plymouth", 50.3755, -4.1427)]),
    r("East of England", 52.2053, 0.1218, [c("Cambridge", 52.2053, 0.1218), c("Luton", 51.8787, -0.4200), c("Peterborough", 52.5695, -0.2405)]),
    r("North East England", 54.9783, -1.6178, [c("Newcastle upon Tyne", 54.9783, -1.6178), c("Sunderland", 54.9069, -1.3838)]),
    r("Scotland", 55.9533, -3.1883, [c("Edinburgh", 55.9533, -3.1883), c("Glasgow", 55.8642, -4.2518), c("Aberdeen", 57.1497, -2.0943)]),
    r("Wales", 51.4816, -3.1791, [c("Cardiff", 51.4816, -3.1791), c("Swansea", 51.6214, -3.9436)]),
    r("Northern Ireland", 54.5973, -5.9301, [c("Belfast", 54.5973, -5.9301)]),
  ],
};

const us: CountryDef = {
  code: "US", name: "United States", lat: 39.8, lng: -98.6,
  regions: [
    r("Texas", 31.0, -100.0, [c("Houston", 29.7604, -95.3698, [["Missouri City", 29.6186, -95.5377], ["Sugar Land", 29.6197, -95.6349]]), c("Dallas", 32.7767, -96.797), c("Austin", 30.2672, -97.7431), c("San Antonio", 29.4241, -98.4936)]),
    r("New York", 42.9, -75.5, [c("New York City", 40.7128, -74.006, [["Brooklyn", 40.6782, -73.9442], ["The Bronx", 40.8448, -73.8648], ["Queens", 40.7282, -73.7949]]), c("Albany", 42.6526, -73.7562), c("Buffalo", 42.8864, -78.8784)]),
    r("California", 36.7, -119.4, [c("Los Angeles", 34.0522, -118.2437), c("San Francisco", 37.7749, -122.4194), c("San Diego", 32.7157, -117.1611), c("Sacramento", 38.5816, -121.4944)]),
    r("Georgia", 32.7, -83.4, [c("Atlanta", 33.749, -84.388, [["Decatur", 33.7748, -84.2963], ["Alpharetta", 34.0754, -84.2941]]), c("Savannah", 32.0809, -81.0912)]),
    r("Maryland", 39.0, -76.8, [c("Baltimore", 39.2904, -76.6122), c("Silver Spring", 38.9907, -77.0261), c("Bowie", 39.0068, -76.7791)]),
    r("Illinois", 40.0, -89.2, [c("Chicago", 41.8781, -87.6298)]),
    r("Florida", 28.0, -82.0, [c("Miami", 25.7617, -80.1918), c("Orlando", 28.5383, -81.3792), c("Tampa", 27.9506, -82.4572)]),
    r("Virginia", 37.5, -78.8, [c("Richmond", 37.5407, -77.436), c("Alexandria", 38.8048, -77.0469)]),
    r("New Jersey", 40.1, -74.5, [c("Newark", 40.7357, -74.1724), c("Jersey City", 40.7178, -74.0431)]),
    r("Massachusetts", 42.3, -71.8, [c("Boston", 42.3601, -71.0589)]),
    r("Washington", 47.4, -120.7, [c("Seattle", 47.6062, -122.3321)]),
    r("North Carolina", 35.5, -79.0, [c("Charlotte", 35.2271, -80.8431), c("Raleigh", 35.7796, -78.6382)]),
    r("District of Columbia", 38.9072, -77.0369, [c("Washington", 38.9072, -77.0369)]),
    r("Ohio", 40.4, -82.9, [c("Columbus", 39.9612, -82.9988)]),
    r("Michigan", 44.3, -85.6, [c("Detroit", 42.3314, -83.0458)]),
    r("Pennsylvania", 41.2, -77.2, [c("Philadelphia", 39.9526, -75.1652)]),
  ],
};

const ca: CountryDef = {
  code: "CA", name: "Canada", lat: 56.1, lng: -106.3,
  regions: [
    r("Ontario", 50.0, -85.0, [c("Toronto", 43.6532, -79.3832, [["Scarborough", 43.7764, -79.2318], ["Etobicoke", 43.6205, -79.5132]]), c("Mississauga", 43.589, -79.6441), c("Ottawa", 45.4215, -75.6972), c("Brampton", 43.7315, -79.7624)]),
    r("Alberta", 53.9, -116.6, [c("Calgary", 51.0447, -114.0719), c("Edmonton", 53.5461, -113.4938)]),
    r("British Columbia", 53.7, -127.6, [c("Vancouver", 49.2827, -123.1207), c("Victoria", 48.4284, -123.3656)]),
    r("Quebec", 52.9, -73.5, [c("Montreal", 45.5019, -73.5674), c("Quebec City", 46.8139, -71.208)]),
    r("Manitoba", 53.8, -98.8, [c("Winnipeg", 49.8951, -97.1384)]),
    r("Nova Scotia", 45.0, -63.0, [c("Halifax", 44.6488, -63.5752)]),
  ],
};

const others: CountryDef[] = [
  { code: "GH", name: "Ghana", lat: 7.9, lng: -1.0, regions: [r("Greater Accra", 5.6037, -0.187, [c("Accra", 5.6037, -0.187)]), r("Ashanti", 6.6885, -1.6244, [c("Kumasi", 6.6885, -1.6244)])] },
  { code: "ZA", name: "South Africa", lat: -30.6, lng: 22.9, regions: [r("Gauteng", -26.2, 28.0, [c("Johannesburg", -26.2041, 28.0473), c("Pretoria", -25.7479, 28.2293)]), r("Western Cape", -33.9, 18.4, [c("Cape Town", -33.9249, 18.4241)])] },
  { code: "KE", name: "Kenya", lat: 0.0, lng: 37.9, regions: [r("Nairobi County", -1.2921, 36.8219, [c("Nairobi", -1.2921, 36.8219)])] },
  { code: "AE", name: "United Arab Emirates", lat: 24.0, lng: 54.0, regions: [r("Dubai", 25.2048, 55.2708, [c("Dubai", 25.2048, 55.2708)]), r("Abu Dhabi", 24.4539, 54.3773, [c("Abu Dhabi", 24.4539, 54.3773)])] },
  { code: "IE", name: "Ireland", lat: 53.4, lng: -8.2, regions: [r("Leinster", 53.35, -6.26, [c("Dublin", 53.3498, -6.2603)])] },
  { code: "DE", name: "Germany", lat: 51.2, lng: 10.4, regions: [r("Berlin", 52.52, 13.405, [c("Berlin", 52.52, 13.405)]), r("Bavaria", 48.1351, 11.582, [c("Munich", 48.1351, 11.582)])] },
  { code: "AU", name: "Australia", lat: -25.3, lng: 133.8, regions: [r("New South Wales", -33.8688, 151.2093, [c("Sydney", -33.8688, 151.2093)]), r("Victoria", -37.8136, 144.9631, [c("Melbourne", -37.8136, 144.9631)])] },
  { code: "SA", name: "Saudi Arabia", lat: 23.9, lng: 45.1, regions: [r("Makkah", 21.3891, 39.8579, [c("Makkah", 21.4225, 39.8262), c("Jeddah", 21.4858, 39.1925)]), r("Riyadh", 24.7136, 46.6753, [c("Riyadh", 24.7136, 46.6753)])] },
];

export const GEO_SEED: CountryDef[] = [nigeria, uk, us, ca, ...others];

export interface GeoSeedPlace {
  id: string; parentId: string | null; kind: "country" | "region" | "city" | "locality"; countryCode: string;
  name: string; lat: number | null; lng: number | null;
}

const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** Flattens the seed into rows with stable ids (country:NG, region:NG:lagos, city:NG:lagos:ikorodu, ...). */
export function flattenGeoSeed(): GeoSeedPlace[] {
  const out: GeoSeedPlace[] = [];
  for (const country of GEO_SEED) {
    const cid = `country:${country.code}`;
    out.push({ id: cid, parentId: null, kind: "country", countryCode: country.code, name: country.name, lat: country.lat, lng: country.lng });
    for (const region of country.regions) {
      const rid = `region:${country.code}:${slug(region.name)}`;
      out.push({ id: rid, parentId: cid, kind: "region", countryCode: country.code, name: region.name, lat: region.lat, lng: region.lng });
      for (const city of region.cities ?? []) {
        const cityId = `city:${country.code}:${slug(region.name)}:${slug(city.name)}`;
        out.push({ id: cityId, parentId: rid, kind: "city", countryCode: country.code, name: city.name, lat: city.lat, lng: city.lng });
        for (const [ln, la, lo] of city.localities ?? []) {
          out.push({
            id: `locality:${country.code}:${slug(region.name)}:${slug(city.name)}:${slug(ln)}`,
            parentId: cityId, kind: "locality", countryCode: country.code, name: ln, lat: la, lng: lo,
          });
        }
      }
    }
  }
  return out;
}
