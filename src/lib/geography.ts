export interface CountryOption {
  code: string;
  name: string;
  flag: string;
  demonym: string;
  regionGroup:
    | "Nigeria"
    | "United Kingdom"
    | "North America"
    | "Europe"
    | "Middle East"
    | "Africa"
    | "Asia-Pacific"
    | "Latin America & Caribbean"
    | "Rest of World";
  popularCities: string[];
}

export const COUNTRIES_AND_DIASPORA: CountryOption[] = [
  {
    code: "NG",
    name: "Nigeria",
    flag: "🇳🇬",
    demonym: "Nigerian",
    regionGroup: "Nigeria",
    popularCities: [
      "Lagos",
      "Ikeja (Lagos)",
      "Lekki / Victoria Island (Lagos)",
      "Ikorodu (Lagos)",
      "Abuja (FCT)",
      "Gwarinpa / Wuse (Abuja)",
      "Ibadan (Oyo)",
      "Ogbomoso (Oyo)",
      "Abeokuta (Ogun)",
      "Ijebu-Ode / Sagamu (Ogun)",
      "Sango-Ota (Ogun)",
      "Port Harcourt (Rivers)",
      "Akure (Ondo)",
      "Ondo Town / Owo (Ondo)",
      "Osogbo (Osun)",
      "Ile-Ife / Ilesa (Osun)",
      "Ilorin (Kwara)",
      "Benin City (Edo)",
      "Enugu",
      "Nsukka (Enugu)",
      "Asaba (Delta)",
      "Warri (Delta)",
      "Kano",
      "Kaduna",
      "Zaria (Kaduna)",
      "Aba (Abia)",
      "Umuahia (Abia)",
      "Yola (Adamawa)",
      "Uyo (Akwa Ibom)",
      "Eket (Akwa Ibom)",
      "Awka (Anambra)",
      "Onitsha / Nnewi (Anambra)",
      "Bauchi",
      "Yenagoa (Bayelsa)",
      "Makurdi (Benue)",
      "Maiduguri (Borno)",
      "Calabar (Cross River)",
      "Abakaliki (Ebonyi)",
      "Ado-Ekiti (Ekiti)",
      "Gombe",
      "Owerri (Imo)",
      "Dutse (Jigawa)",
      "Katsina",
      "Birnin Kebbi (Kebbi)",
      "Lokoja (Kogi)",
      "Lafia (Nasarawa)",
      "Minna (Niger)",
      "Jos (Plateau)",
      "Sokoto",
      "Jalingo (Taraba)",
      "Damaturu (Yobe)",
      "Gusau (Zamfara)",
    ],
  },
  {
    code: "GB",
    name: "United Kingdom",
    flag: "🇬🇧",
    demonym: "British",
    regionGroup: "United Kingdom",
    popularCities: [
      "London",
      "Manchester",
      "Birmingham",
      "Leeds",
      "Glasgow",
      "Liverpool",
      "Edinburgh",
      "Bristol",
      "Coventry",
      "Nottingham",
      "Sheffield",
      "Leicester",
      "Newcastle upon Tyne",
      "Cardiff",
      "Belfast",
      "Reading / Slough",
      "Milton Keynes",
    ],
  },
  {
    code: "US",
    name: "United States",
    flag: "🇺🇸",
    demonym: "American",
    regionGroup: "North America",
    popularCities: [
      "Houston (Texas)",
      "Dallas / Fort Worth (Texas)",
      "Austin (Texas)",
      "Atlanta (Georgia)",
      "New York City",
      "Newark / Jersey City (NJ)",
      "Maryland / Washington DMV",
      "Chicago (Illinois)",
      "Los Angeles (California)",
      "San Francisco / Bay Area (CA)",
      "Miami (Florida)",
      "Orlando (Florida)",
      "Boston (Massachusetts)",
      "Philadelphia (Pennsylvania)",
      "Detroit (Michigan)",
      "Minneapolis (Minnesota)",
      "Seattle (Washington)",
      "Charlotte (North Carolina)",
    ],
  },
  {
    code: "CA",
    name: "Canada",
    flag: "🇨🇦",
    demonym: "Canadian",
    regionGroup: "North America",
    popularCities: [
      "Toronto (Ontario)",
      "Brampton / Mississauga (Ontario)",
      "Ottawa (Ontario)",
      "Hamilton / London (Ontario)",
      "Calgary (Alberta)",
      "Edmonton (Alberta)",
      "Vancouver (British Columbia)",
      "Montreal (Quebec)",
      "Winnipeg (Manitoba)",
      "Saskatoon / Regina (Saskatchewan)",
      "Halifax (Nova Scotia)",
    ],
  },
  {
    code: "IE",
    name: "Ireland",
    flag: "🇮🇪",
    demonym: "Irish",
    regionGroup: "Europe",
    popularCities: ["Dublin", "Cork", "Galway", "Limerick", "Waterford", "Drogheda", "Dundalk"],
  },
  {
    code: "DE",
    name: "Germany",
    flag: "🇩🇪",
    demonym: "German",
    regionGroup: "Europe",
    popularCities: [
      "Berlin",
      "Frankfurt",
      "Hamburg",
      "Munich",
      "Cologne",
      "Düsseldorf",
      "Stuttgart",
      "Leipzig",
    ],
  },
  {
    code: "AE",
    name: "United Arab Emirates",
    flag: "🇦🇪",
    demonym: "Emirati",
    regionGroup: "Middle East",
    popularCities: ["Dubai", "Abu Dhabi", "Sharjah", "Ajman", "Ras Al Khaimah"],
  },
  {
    code: "GH",
    name: "Ghana",
    flag: "🇬🇭",
    demonym: "Ghanaian",
    regionGroup: "Africa",
    popularCities: ["Accra", "Kumasi", "Tema", "Takoradi", "Tamale", "Cape Coast", "Sunyani"],
  },
  {
    code: "ZA",
    name: "South Africa",
    flag: "🇿🇦",
    demonym: "South African",
    regionGroup: "Africa",
    popularCities: [
      "Johannesburg",
      "Cape Town",
      "Pretoria",
      "Durban",
      "Gqeberha (Port Elizabeth)",
      "Bloemfontein",
    ],
  },
  {
    code: "KE",
    name: "Kenya",
    flag: "🇰🇪",
    demonym: "Kenyan",
    regionGroup: "Africa",
    popularCities: ["Nairobi", "Mombasa", "Kisumu", "Nakuru", "Eldoret", "Thika"],
  },
  {
    code: "IT",
    name: "Italy",
    flag: "🇮🇹",
    demonym: "Italian",
    regionGroup: "Europe",
    popularCities: ["Milan", "Rome", "Turin", "Bologna", "Naples", "Florence", "Venice"],
  },
  {
    code: "FR",
    name: "France",
    flag: "🇫🇷",
    demonym: "French",
    regionGroup: "Europe",
    popularCities: ["Paris", "Lyon", "Marseille", "Toulouse", "Lille", "Nice", "Bordeaux"],
  },
  {
    code: "AU",
    name: "Australia",
    flag: "🇦🇺",
    demonym: "Australian",
    regionGroup: "Asia-Pacific",
    popularCities: ["Sydney", "Melbourne", "Brisbane", "Perth", "Adelaide", "Canberra"],
  },
  {
    code: "QA",
    name: "Qatar",
    flag: "🇶🇦",
    demonym: "Qatari",
    regionGroup: "Middle East",
    popularCities: ["Doha", "Al Wakrah", "Al Khor", "Lusail"],
  },
];

type CompactCountrySeed = readonly [
  code: string,
  name: string,
  flag: string,
  demonym: string,
  regionGroup: CountryOption["regionGroup"],
  cities: string[],
];

const ADDITIONAL_WORLD_COUNTRIES: CompactCountrySeed[] = [
  ["AF", "Afghanistan", "🇦🇫", "Afghan", "Asia-Pacific", ["Kabul", "Kandahar", "Herat", "Mazar-i-Sharif"]],
  ["AL", "Albania", "🇦🇱", "Albanian", "Europe", ["Tirana", "Durrës", "Vlorë", "Shkodër"]],
  ["DZ", "Algeria", "🇩🇿", "Algerian", "Africa", ["Algiers", "Oran", "Constantine", "Annaba"]],
  ["AD", "Andorra", "🇦🇩", "Andorran", "Europe", ["Andorra la Vella", "Escaldes-Engordany"]],
  ["AO", "Angola", "🇦🇴", "Angolan", "Africa", ["Luanda", "Huambo", "Lobito", "Benguela"]],
  ["AG", "Antigua and Barbuda", "🇦🇬", "Antiguan", "Latin America & Caribbean", ["St. John's", "All Saints"]],
  ["AR", "Argentina", "🇦🇷", "Argentine", "Latin America & Caribbean", ["Buenos Aires", "Córdoba", "Rosario", "Mendoza"]],
  ["AM", "Armenia", "🇦🇲", "Armenian", "Asia-Pacific", ["Yerevan", "Gyumri", "Vanadzor"]],
  ["AT", "Austria", "🇦🇹", "Austrian", "Europe", ["Vienna", "Graz", "Linz", "Salzburg", "Innsbruck"]],
  ["AZ", "Azerbaijan", "🇦🇿", "Azerbaijani", "Asia-Pacific", ["Baku", "Ganja", "Sumqayit"]],
  ["BS", "Bahamas", "🇧🇸", "Bahamian", "Latin America & Caribbean", ["Nassau", "Freeport"]],
  ["BH", "Bahrain", "🇧🇭", "Bahraini", "Middle East", ["Manama", "Riffa", "Muharraq"]],
  ["BD", "Bangladesh", "🇧🇩", "Bangladeshi", "Asia-Pacific", ["Dhaka", "Chattogram", "Sylhet", "Khulna"]],
  ["BB", "Barbados", "🇧🇧", "Barbadian", "Latin America & Caribbean", ["Bridgetown", "Speightstown"]],
  ["BY", "Belarus", "🇧🇾", "Belarusian", "Europe", ["Minsk", "Gomel", "Brest", "Grodno"]],
  ["BE", "Belgium", "🇧🇪", "Belgian", "Europe", ["Brussels", "Antwerp", "Ghent", "Bruges", "Liège"]],
  ["BZ", "Belize", "🇧🇿", "Belizean", "Latin America & Caribbean", ["Belize City", "Belmopan", "San Ignacio"]],
  ["BJ", "Benin", "🇧🇯", "Beninese", "Africa", ["Cotonou", "Porto-Novo", "Parakou", "Abomey-Calavi"]],
  ["BT", "Bhutan", "🇧🇹", "Bhutanese", "Asia-Pacific", ["Thimphu", "Phuntsholing", "Paro"]],
  ["BO", "Bolivia", "🇧🇴", "Bolivian", "Latin America & Caribbean", ["La Paz", "Santa Cruz de la Sierra", "Cochabamba"]],
  ["BA", "Bosnia and Herzegovina", "🇧🇦", "Bosnian", "Europe", ["Sarajevo", "Banja Luka", "Mostar"]],
  ["BW", "Botswana", "🇧🇼", "Motswana", "Africa", ["Gaborone", "Francistown", "Maun", "Molepolole"]],
  ["BR", "Brazil", "🇧🇷", "Brazilian", "Latin America & Caribbean", ["São Paulo", "Rio de Janeiro", "Brasília", "Salvador", "Belo Horizonte"]],
  ["BN", "Brunei", "🇧🇳", "Bruneian", "Asia-Pacific", ["Bandar Seri Begawan", "Kuala Belait"]],
  ["BG", "Bulgaria", "🇧🇬", "Bulgarian", "Europe", ["Sofia", "Plovdiv", "Varna", "Burgas"]],
  ["BF", "Burkina Faso", "🇧🇫", "Burkinabe", "Africa", ["Ouagadougou", "Bobo-Dioulasso", "Koudougou"]],
  ["BI", "Burundi", "🇧🇮", "Burundian", "Africa", ["Bujumbura", "Gitega", "Ngozi"]],
  ["CV", "Cabo Verde", "🇨🇻", "Cape Verdean", "Africa", ["Praia", "Mindelo", "Santa Maria"]],
  ["KH", "Cambodia", "🇰🇭", "Cambodian", "Asia-Pacific", ["Phnom Penh", "Siem Reap", "Battambang"]],
  ["CM", "Cameroon", "🇨🇲", "Cameroonian", "Africa", ["Douala", "Yaoundé", "Bamenda", "Buea", "Bafoussam", "Garoua"]],
  ["CF", "Central African Republic", "🇨🇫", "Central African", "Africa", ["Bangui", "Bimbo", "Berbérati"]],
  ["TD", "Chad", "🇹🇩", "Chadian", "Africa", ["N'Djamena", "Moundou", "Sarh", "Abéché"]],
  ["CL", "Chile", "🇨🇱", "Chilean", "Latin America & Caribbean", ["Santiago", "Valparaíso", "Concepción"]],
  ["CN", "China", "🇨🇳", "Chinese", "Asia-Pacific", ["Beijing", "Shanghai", "Guangzhou", "Shenzhen", "Chengdu", "Hangzhou"]],
  ["CO", "Colombia", "🇨🇴", "Colombian", "Latin America & Caribbean", ["Bogotá", "Medellín", "Cali", "Barranquilla", "Cartagena"]],
  ["KM", "Comoros", "🇰🇲", "Comorian", "Africa", ["Moroni", "Mutsamudu"]],
  ["CG", "Congo", "🇨🇬", "Congolese", "Africa", ["Brazzaville", "Pointe-Noire", "Dolisie"]],
  ["CD", "Congo (DRC)", "🇨🇩", "Congolese (DRC)", "Africa", ["Kinshasa", "Lubumbashi", "Goma", "Mbuji-Mayi"]],
  ["CR", "Costa Rica", "🇨🇷", "Costa Rican", "Latin America & Caribbean", ["San José", "Alajuela", "Cartago"]],
  ["CI", "Côte d'Ivoire", "🇨🇮", "Ivorian", "Africa", ["Abidjan", "Yamoussoukro", "Bouaké", "San-Pédro"]],
  ["HR", "Croatia", "🇭🇷", "Croatian", "Europe", ["Zagreb", "Split", "Rijeka", "Dubrovnik"]],
  ["CU", "Cuba", "🇨🇺", "Cuban", "Latin America & Caribbean", ["Havana", "Santiago de Cuba", "Camagüey"]],
  ["CY", "Cyprus", "🇨🇾", "Cypriot", "Europe", ["Nicosia", "Limassol", "Larnaca", "Paphos"]],
  ["CZ", "Czechia", "🇨🇿", "Czech", "Europe", ["Prague", "Brno", "Ostrava", "Plzeň"]],
  ["DK", "Denmark", "🇩🇰", "Danish", "Europe", ["Copenhagen", "Aarhus", "Odense", "Aalborg"]],
  ["DJ", "Djibouti", "🇩🇯", "Djiboutian", "Africa", ["Djibouti City", "Ali Sabieh"]],
  ["DM", "Dominica", "🇩🇲", "Dominican (Commonwealth)", "Latin America & Caribbean", ["Roseau", "Portsmouth"]],
  ["DO", "Dominican Republic", "🇩🇴", "Dominican", "Latin America & Caribbean", ["Santo Domingo", "Santiago de los Caballeros", "Punta Cana"]],
  ["EC", "Ecuador", "🇪🇨", "Ecuadorian", "Latin America & Caribbean", ["Quito", "Guayaquil", "Cuenca"]],
  ["EG", "Egypt", "🇪🇬", "Egyptian", "Africa", ["Cairo", "Alexandria", "Giza", "Sharm El Sheikh", "Luxor"]],
  ["SV", "El Salvador", "🇸🇻", "Salvadoran", "Latin America & Caribbean", ["San Salvador", "Santa Ana", "San Miguel"]],
  ["GQ", "Equatorial Guinea", "🇬🇶", "Equatoguinean", "Africa", ["Malabo", "Bata"]],
  ["ER", "Eritrea", "🇪🇷", "Eritrean", "Africa", ["Asmara", "Massawa", "Keren"]],
  ["EE", "Estonia", "🇪🇪", "Estonian", "Europe", ["Tallinn", "Tartu", "Narva"]],
  ["SZ", "Eswatini", "🇸🇿", "Swazi", "Africa", ["Mbabane", "Manzini"]],
  ["ET", "Ethiopia", "🇪🇹", "Ethiopian", "Africa", ["Addis Ababa", "Dire Dawa", "Hawassa", "Adama"]],
  ["FJ", "Fiji", "🇫🇯", "Fijian", "Asia-Pacific", ["Suva", "Nadi", "Lautoka"]],
  ["FI", "Finland", "🇫🇮", "Finnish", "Europe", ["Helsinki", "Espoo", "Tampere", "Turku"]],
  ["GA", "Gabon", "🇬🇦", "Gabonese", "Africa", ["Libreville", "Port-Gentil", "Franceville"]],
  ["GM", "Gambia", "🇬🇲", "Gambian", "Africa", ["Banjul", "Serekunda", "Brikama"]],
  ["GE", "Georgia", "🇬🇪", "Georgian", "Asia-Pacific", ["Tbilisi", "Batumi", "Kutaisi"]],
  ["GR", "Greece", "🇬🇷", "Greek", "Europe", ["Athens", "Thessaloniki", "Patras", "Heraklion"]],
  ["GD", "Grenada", "🇬🇩", "Grenadian", "Latin America & Caribbean", ["St. George's", "Gouyave"]],
  ["GT", "Guatemala", "🇬🇹", "Guatemalan", "Latin America & Caribbean", ["Guatemala City", "Antigua Guatemala", "Quetzaltenango"]],
  ["GN", "Guinea", "🇬🇳", "Guinean", "Africa", ["Conakry", "Nzérékoré", "Kankan"]],
  ["GW", "Guinea-Bissau", "🇬🇼", "Bissau-Guinean", "Africa", ["Bissau", "Bafatá"]],
  ["GY", "Guyana", "🇬🇾", "Guyanese", "Latin America & Caribbean", ["Georgetown", "Linden", "New Amsterdam"]],
  ["HT", "Haiti", "🇭🇹", "Haitian", "Latin America & Caribbean", ["Port-au-Prince", "Cap-Haïtien"]],
  ["HN", "Honduras", "🇭🇳", "Honduran", "Latin America & Caribbean", ["Tegucigalpa", "San Pedro Sula"]],
  ["HU", "Hungary", "🇭🇺", "Hungarian", "Europe", ["Budapest", "Debrecen", "Szeged"]],
  ["IS", "Iceland", "🇮🇸", "Icelandic", "Europe", ["Reykjavík", "Akureyri"]],
  ["IN", "India", "🇮🇳", "Indian", "Asia-Pacific", ["Mumbai", "New Delhi", "Bengaluru", "Hyderabad", "Chennai", "Kolkata", "Pune"]],
  ["ID", "Indonesia", "🇮🇩", "Indonesian", "Asia-Pacific", ["Jakarta", "Surabaya", "Bandung", "Medan", "Bali (Denpasar)"]],
  ["IR", "Iran", "🇮🇷", "Iranian", "Middle East", ["Tehran", "Mashhad", "Isfahan", "Shiraz"]],
  ["IQ", "Iraq", "🇮🇶", "Iraqi", "Middle East", ["Baghdad", "Erbil", "Basra", "Mosul"]],
  ["IL", "Israel", "🇮🇱", "Israeli", "Middle East", ["Tel Aviv", "Jerusalem", "Haifa"]],
  ["JM", "Jamaica", "🇯🇲", "Jamaican", "Latin America & Caribbean", ["Kingston", "Montego Bay", "Spanish Town"]],
  ["JP", "Japan", "🇯🇵", "Japanese", "Asia-Pacific", ["Tokyo", "Osaka", "Yokohama", "Nagoya", "Kyoto", "Fukuoka"]],
  ["JO", "Jordan", "🇯🇴", "Jordanian", "Middle East", ["Amman", "Irbid", "Aqaba"]],
  ["KZ", "Kazakhstan", "🇰🇿", "Kazakhstani", "Asia-Pacific", ["Almaty", "Astana", "Shymkent"]],
  ["KI", "Kiribati", "🇰🇮", "I-Kiribati", "Asia-Pacific", ["South Tarawa"]],
  ["KW", "Kuwait", "🇰🇼", "Kuwaiti", "Middle East", ["Kuwait City", "Hawalli", "Salmiya"]],
  ["KG", "Kyrgyzstan", "🇰🇬", "Kyrgyz", "Asia-Pacific", ["Bishkek", "Osh"]],
  ["LA", "Laos", "🇱🇦", "Lao", "Asia-Pacific", ["Vientiane", "Luang Prabang"]],
  ["LV", "Latvia", "🇱🇻", "Latvian", "Europe", ["Riga", "Daugavpils", "Liepāja"]],
  ["LB", "Lebanon", "🇱🇧", "Lebanese", "Middle East", ["Beirut", "Tripoli", "Sidon"]],
  ["LS", "Lesotho", "🇱🇸", "Basotho", "Africa", ["Maseru", "Teyateyaneng"]],
  ["LR", "Liberia", "🇱🇷", "Liberian", "Africa", ["Monrovia", "Gbarnga", "Buchanan"]],
  ["LY", "Libya", "🇱🇾", "Libyan", "Africa", ["Tripoli", "Benghazi", "Misrata"]],
  ["LI", "Liechtenstein", "🇱🇮", "Liechtensteiner", "Europe", ["Vaduz", "Schaan"]],
  ["LT", "Lithuania", "🇱🇹", "Lithuanian", "Europe", ["Vilnius", "Kaunas", "Klaipėda"]],
  ["LU", "Luxembourg", "🇱🇺", "Luxembourgish", "Europe", ["Luxembourg City", "Esch-sur-Alzette"]],
  ["MG", "Madagascar", "🇲🇬", "Malagasy", "Africa", ["Antananarivo", "Toamasina", "Antsirabe"]],
  ["MW", "Malawi", "🇲🇼", "Malawian", "Africa", ["Lilongwe", "Blantyre", "Mzuzu"]],
  ["MY", "Malaysia", "🇲🇾", "Malaysian", "Asia-Pacific", ["Kuala Lumpur", "George Town (Penang)", "Johor Bahru", "Shah Alam"]],
  ["MV", "Maldives", "🇲🇻", "Maldivian", "Asia-Pacific", ["Malé", "Addu City"]],
  ["ML", "Mali", "🇲🇱", "Malian", "Africa", ["Bamako", "Sikasso", "Mopti"]],
  ["MT", "Malta", "🇲🇹", "Maltese", "Europe", ["Valletta", "Birkirkara", "Sliema"]],
  ["MH", "Marshall Islands", "🇲🇭", "Marshallese", "Asia-Pacific", ["Majuro"]],
  ["MR", "Mauritania", "🇲🇷", "Mauritanian", "Africa", ["Nouakchott", "Nouadhibou"]],
  ["MU", "Mauritius", "🇲🇺", "Mauritian", "Africa", ["Port Louis", "Curepipe", "Quatre Bornes"]],
  ["MX", "Mexico", "🇲🇽", "Mexican", "Latin America & Caribbean", ["Mexico City", "Guadalajara", "Monterrey", "Cancún", "Tijuana"]],
  ["FM", "Micronesia", "🇫🇲", "Micronesian", "Asia-Pacific", ["Palikir", "Weno"]],
  ["MD", "Moldova", "🇲🇩", "Moldovan", "Europe", ["Chișinău", "Bălți"]],
  ["MC", "Monaco", "🇲🇨", "Monégasque", "Europe", ["Monaco", "Monte Carlo"]],
  ["MN", "Mongolia", "🇲🇳", "Mongolian", "Asia-Pacific", ["Ulaanbaatar", "Erdenet"]],
  ["ME", "Montenegro", "🇲🇪", "Montenegrin", "Europe", ["Podgorica", "Nikšić", "Budva"]],
  ["MA", "Morocco", "🇲🇦", "Moroccan", "Africa", ["Casablanca", "Rabat", "Marrakesh", "Tangier", "Fez"]],
  ["MZ", "Mozambique", "🇲🇿", "Mozambican", "Africa", ["Maputo", "Matola", "Beira", "Nampula"]],
  ["MM", "Myanmar", "🇲🇲", "Burmese", "Asia-Pacific", ["Yangon", "Mandalay", "Naypyidaw"]],
  ["NA", "Namibia", "🇳🇦", "Namibian", "Africa", ["Windhoek", "Walvis Bay", "Swakopmund"]],
  ["NR", "Nauru", "🇳🇷", "Nauruan", "Asia-Pacific", ["Yaren"]],
  ["NP", "Nepal", "🇳🇵", "Nepali", "Asia-Pacific", ["Kathmandu", "Pokhara", "Lalitpur"]],
  ["NL", "Netherlands", "🇳🇱", "Dutch", "Europe", ["Amsterdam", "Rotterdam", "The Hague", "Utrecht", "Eindhoven"]],
  ["NZ", "New Zealand", "🇳🇿", "New Zealander", "Asia-Pacific", ["Auckland", "Wellington", "Christchurch", "Hamilton"]],
  ["NI", "Nicaragua", "🇳🇮", "Nicaraguan", "Latin America & Caribbean", ["Managua", "León", "Granada"]],
  ["NE", "Niger", "🇳🇪", "Nigerien", "Africa", ["Niamey", "Zinder", "Maradi"]],
  ["KP", "North Korea", "🇰🇵", "North Korean", "Asia-Pacific", ["Pyongyang"]],
  ["MK", "North Macedonia", "🇲🇰", "Macedonian", "Europe", ["Skopje", "Bitola"]],
  ["NO", "Norway", "🇳🇴", "Norwegian", "Europe", ["Oslo", "Bergen", "Trondheim", "Stavanger"]],
  ["OM", "Oman", "🇴🇲", "Omani", "Middle East", ["Muscat", "Salalah", "Sohar"]],
  ["PK", "Pakistan", "🇵🇰", "Pakistani", "Asia-Pacific", ["Karachi", "Lahore", "Islamabad", "Rawalpindi", "Faisalabad"]],
  ["PW", "Palau", "🇵🇼", "Palauan", "Asia-Pacific", ["Ngerulmud", "Koror"]],
  ["PS", "Palestine", "🇵🇸", "Palestinian", "Middle East", ["Ramallah", "Gaza City", "Nablus", "Hebron"]],
  ["PA", "Panama", "🇵🇦", "Panamanian", "Latin America & Caribbean", ["Panama City", "Colón", "David"]],
  ["PG", "Papua New Guinea", "🇵🇬", "Papua New Guinean", "Asia-Pacific", ["Port Moresby", "Lae"]],
  ["PY", "Paraguay", "🇵🇾", "Paraguayan", "Latin America & Caribbean", ["Asunción", "Ciudad del Este"]],
  ["PE", "Peru", "🇵🇪", "Peruvian", "Latin America & Caribbean", ["Lima", "Arequipa", "Cusco"]],
  ["PH", "Philippines", "🇵🇭", "Filipino", "Asia-Pacific", ["Manila", "Quezon City", "Cebu City", "Davao City"]],
  ["PL", "Poland", "🇵🇱", "Polish", "Europe", ["Warsaw", "Kraków", "Wrocław", "Gdańsk", "Poznań", "Łódź"]],
  ["PT", "Portugal", "🇵🇹", "Portuguese", "Europe", ["Lisbon", "Porto", "Braga", "Faro"]],
  ["RO", "Romania", "🇷🇴", "Romanian", "Europe", ["Bucharest", "Cluj-Napoca", "Timișoara", "Iași"]],
  ["RU", "Russia", "🇷🇺", "Russian", "Europe", ["Moscow", "Saint Petersburg", "Kazan", "Novosibirsk"]],
  ["RW", "Rwanda", "🇷🇼", "Rwandan", "Africa", ["Kigali", "Butare (Huye)", "Rubavu (Gisenyi)"]],
  ["KN", "Saint Kitts and Nevis", "🇰🇳", "Kittitian / Nevisian", "Latin America & Caribbean", ["Basseterre", "Charlestown"]],
  ["LC", "Saint Lucia", "🇱🇨", "Saint Lucian", "Latin America & Caribbean", ["Castries", "Vieux Fort"]],
  ["VC", "Saint Vincent and the Grenadines", "🇻🇨", "Vincentian", "Latin America & Caribbean", ["Kingstown"]],
  ["WS", "Samoa", "🇼🇸", "Samoan", "Asia-Pacific", ["Apia"]],
  ["SM", "San Marino", "🇸🇲", "Sammarinese", "Europe", ["City of San Marino", "Serravalle"]],
  ["ST", "São Tomé and Príncipe", "🇸🇹", "São Toméan", "Africa", ["São Tomé"]],
  ["SA", "Saudi Arabia", "🇸🇦", "Saudi", "Middle East", ["Riyadh", "Jeddah", "Dammam", "Mecca", "Medina"]],
  ["SN", "Senegal", "🇸🇳", "Senegalese", "Africa", ["Dakar", "Thiès", "Saint-Louis", "Touba"]],
  ["RS", "Serbia", "🇷🇸", "Serbian", "Europe", ["Belgrade", "Novi Sad", "Niš"]],
  ["SC", "Seychelles", "🇸🇨", "Seychellois", "Africa", ["Victoria"]],
  ["SL", "Sierra Leone", "🇸🇱", "Sierra Leonean", "Africa", ["Freetown", "Bo", "Kenema", "Makeni"]],
  ["SG", "Singapore", "🇸🇬", "Singaporean", "Asia-Pacific", ["Singapore (Central)", "Jurong", "Tampines", "Woodlands"]],
  ["SK", "Slovakia", "🇸🇰", "Slovak", "Europe", ["Bratislava", "Košice", "Žilina"]],
  ["SI", "Slovenia", "🇸🇮", "Slovene", "Europe", ["Ljubljana", "Maribor", "Koper"]],
  ["SB", "Solomon Islands", "🇸🇧", "Solomon Islander", "Asia-Pacific", ["Honiara"]],
  ["SO", "Somalia", "🇸🇴", "Somali", "Africa", ["Mogadishu", "Hargeisa", "Kismayo", "Bosaso"]],
  ["KR", "South Korea", "🇰🇷", "South Korean", "Asia-Pacific", ["Seoul", "Busan", "Incheon", "Daegu", "Daejeon"]],
  ["SS", "South Sudan", "🇸🇸", "South Sudanese", "Africa", ["Juba", "Wau", "Malakal"]],
  ["ES", "Spain", "🇪🇸", "Spanish", "Europe", ["Madrid", "Barcelona", "Valencia", "Seville", "Málaga", "Bilbao"]],
  ["LK", "Sri Lanka", "🇱🇰", "Sri Lankan", "Asia-Pacific", ["Colombo", "Kandy", "Galle"]],
  ["SD", "Sudan", "🇸🇩", "Sudanese", "Africa", ["Khartoum", "Omdurman", "Port Sudan"]],
  ["SR", "Suriname", "🇸🇷", "Surinamese", "Latin America & Caribbean", ["Paramaribo"]],
  ["SE", "Sweden", "🇸🇪", "Swedish", "Europe", ["Stockholm", "Gothenburg", "Malmö", "Uppsala"]],
  ["CH", "Switzerland", "🇨🇭", "Swiss", "Europe", ["Zurich", "Geneva", "Basel", "Bern", "Lausanne"]],
  ["SY", "Syria", "🇸🇾", "Syrian", "Middle East", ["Damascus", "Aleppo", "Homs"]],
  ["TW", "Taiwan", "🇹🇼", "Taiwanese", "Asia-Pacific", ["Taipei", "New Taipei", "Taichung", "Kaohsiung"]],
  ["TJ", "Tajikistan", "🇹🇯", "Tajik", "Asia-Pacific", ["Dushanbe", "Khujand"]],
  ["TZ", "Tanzania", "🇹🇿", "Tanzanian", "Africa", ["Dar es Salaam", "Dodoma", "Arusha", "Mwanza", "Zanzibar City"]],
  ["TH", "Thailand", "🇹🇭", "Thai", "Asia-Pacific", ["Bangkok", "Chiang Mai", "Phuket", "Pattaya"]],
  ["TL", "Timor-Leste", "🇹🇱", "Timorese", "Asia-Pacific", ["Dili"]],
  ["TG", "Togo", "🇹🇬", "Togolese", "Africa", ["Lomé", "Sokodé", "Kara"]],
  ["TO", "Tonga", "🇹🇴", "Tongan", "Asia-Pacific", ["Nukuʻalofa"]],
  ["TT", "Trinidad and Tobago", "🇹🇹", "Trinidadian / Tobagonian", "Latin America & Caribbean", ["Port of Spain", "San Fernando", "Chaguanas"]],
  ["TN", "Tunisia", "🇹🇳", "Tunisian", "Africa", ["Tunis", "Sfax", "Sousse"]],
  ["TR", "Turkey", "🇹🇷", "Turkish", "Middle East", ["Istanbul", "Ankara", "İzmir", "Antalya", "Bursa"]],
  ["TM", "Turkmenistan", "🇹🇲", "Turkmen", "Asia-Pacific", ["Ashgabat", "Türkmenabat"]],
  ["TV", "Tuvalu", "🇹🇻", "Tuvaluan", "Asia-Pacific", ["Funafuti"]],
  ["UG", "Uganda", "🇺🇬", "Ugandan", "Africa", ["Kampala", "Entebbe", "Jinja", "Mbarara"]],
  ["UA", "Ukraine", "🇺🇦", "Ukrainian", "Europe", ["Kyiv", "Lviv", "Odesa", "Kharkiv", "Dnipro"]],
  ["UY", "Uruguay", "🇺🇾", "Uruguayan", "Latin America & Caribbean", ["Montevideo", "Punta del Este"]],
  ["UZ", "Uzbekistan", "🇺🇿", "Uzbek", "Asia-Pacific", ["Tashkent", "Samarkand", "Bukhara"]],
  ["VU", "Vanuatu", "🇻🇺", "Ni-Vanuatu", "Asia-Pacific", ["Port Vila", "Luganville"]],
  ["VA", "Vatican City", "🇻🇦", "Vatican", "Europe", ["Vatican City"]],
  ["VE", "Venezuela", "🇻🇪", "Venezuelan", "Latin America & Caribbean", ["Caracas", "Maracaibo", "Valencia"]],
  ["VN", "Vietnam", "🇻🇳", "Vietnamese", "Asia-Pacific", ["Ho Chi Minh City", "Hanoi", "Da Nang"]],
  ["YE", "Yemen", "🇾🇪", "Yemeni", "Middle East", ["Sana'a", "Aden", "Taiz"]],
  ["ZM", "Zambia", "🇿🇲", "Zambian", "Africa", ["Lusaka", "Ndola", "Kitwe", "Livingstone"]],
  ["ZW", "Zimbabwe", "🇿🇼", "Zimbabwean", "Africa", ["Harare", "Bulawayo", "Mutare", "Victoria Falls"]],
];

export const WORLD_COUNTRIES_ALPHABETICAL: CountryOption[] = [
  ...COUNTRIES_AND_DIASPORA,
  ...ADDITIONAL_WORLD_COUNTRIES.map(
    ([code, name, flag, demonym, regionGroup, popularCities]) => ({
      code,
      name,
      flag,
      demonym,
      regionGroup,
      popularCities,
    })
  ),
].sort((a, b) => a.name.localeCompare(b.name));

const FEATURED_CODES = new Set(COUNTRIES_AND_DIASPORA.map((c) => c.code));

export const ALL_COUNTRIES: CountryOption[] = [
  ...COUNTRIES_AND_DIASPORA,
  ...WORLD_COUNTRIES_ALPHABETICAL.filter((c) => !FEATURED_CODES.has(c.code)),
];

export const NATIONALITIES: Array<{
  code: string;
  flag: string;
  nationality: string;
  countryName: string;
}> = ALL_COUNTRIES.map((c) => ({
  code: c.code,
  flag: c.flag,
  nationality: c.demonym,
  countryName: c.name,
}));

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

export const COUNTRY_PAYMENT_RAILS: readonly string[] = [
  "Bank transfer",
  "OPay",
  "PalmPay",
  "Moniepoint",
  "Kuda",
  "Zelle",
  "Wise",
  "PayPal",
  "Revolut",
  "Monzo",
  "Interac e-Transfer",
  "Apple Pay",
  "Cash App",
  "USDT (TRC20)",
];

export const BANK_AND_WALLET_OPTIONS: readonly string[] = [
  "OPay",
  "PalmPay",
  "Kuda",
  "Moniepoint",
  "GTBank",
  "Access Bank",
  "Zenith Bank",
  "UBA (United Bank for Africa)",
  "First Bank of Nigeria",
  "Fidelity Bank",
  "Stanbic IBTC",
  "Sterling Bank",
  "Wema Bank / ALAT",
  "FCMB",
  "Ecobank",
  "Providus Bank",
  "Polaris Bank",
  "Union Bank",
  "Jaiz Bank",
  "Taj Bank",
  "Monzo (UK)",
  "Revolut",
  "Wise",
  "Lloyds / Barclays / HSBC (UK)",
  "Chase / Bank of America (US)",
  "Zelle (US)",
  "Cash App",
  "TD / RBC / Interac (Canada)",
  "PayPal",
];

export const AGE_RANGE_OPTIONS: readonly string[] = [
  "18-24",
  "25-29",
  "30-34",
  "35-39",
  "40-49",
  "50+",
];

export const EDUCATION_LEVEL_OPTIONS: readonly string[] = [
  "Secondary / High School (SSCE)",
  "OND / NCE / Diploma",
  "HND / Bachelor's Degree",
  "Master's Degree",
  "Doctorate / PhD",
  "Vocational / Trade Certification",
  "Prefer not to say",
];

export function findCountryOption(
  countryNameOrCode: string | null | undefined
): CountryOption | undefined {
  if (!countryNameOrCode) return undefined;
  const clean = countryNameOrCode.trim();
  const lower = clean.toLowerCase();
  if (!lower) return undefined;

  if (
    lower === "uk" ||
    lower === "u.k." ||
    lower === "england" ||
    lower.includes("united kingdom")
  ) {
    return ALL_COUNTRIES.find((c) => c.code === "GB");
  }
  if (
    lower === "usa" ||
    lower === "u.s.a." ||
    lower === "us" ||
    lower.includes("united states")
  ) {
    return ALL_COUNTRIES.find((c) => c.code === "US");
  }
  if (lower === "uae" || lower.includes("emirates")) {
    return ALL_COUNTRIES.find((c) => c.code === "AE");
  }
  if (lower === "naija" || lower === "nigeria") {
    return ALL_COUNTRIES.find((c) => c.code === "NG");
  }

  return ALL_COUNTRIES.find(
    (c) =>
      c.name.toLowerCase() === lower ||
      c.code.toLowerCase() === lower ||
      c.demonym.toLowerCase() === lower
  );
}

export function getCountryFlag(countryName: string | null | undefined): string {
  return findCountryOption(countryName)?.flag ?? "🌍";
}

export function normalizeCountryLabel(raw: string | null | undefined): string {
  if (!raw || !raw.trim()) return "Unspecified";
  const clean = raw.trim();
  if (clean.toLowerCase() === "other country") return "Unspecified";
  return findCountryOption(clean)?.name ?? clean;
}

export function normalizeNationalityLabel(raw: string | null | undefined): string {
  if (!raw || !raw.trim()) return "Unspecified";
  const clean = raw.trim();
  const match = findCountryOption(clean);
  if (match) return match.demonym;
  return clean;
}

export function getCitiesForCountry(countryName: string | null | undefined): string[] {
  const found = findCountryOption(countryName);
  if (found && found.popularCities.length > 0) {
    return found.popularCities;
  }
  return ALL_COUNTRIES[0].popularCities;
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
