export interface SportsEventFact {
  competition: string;
  year: number;
  winner: string;
  host: string;
  note: string;
}

export interface ArtsWorkFact {
  title: string;
  creator: string;
  medium: "Afrobeats & Nigerian Music" | "Nollywood & Cinema" | "World Music" | "Fine Arts & Architecture";
  year: number;
  note: string;
}

export interface InstitutionFact {
  acronym: string;
  fullName: string;
  scope: "Nigeria" | "Africa" | "Global";
  headquarters: string;
  mandate: string;
}

export interface InventionFact {
  invention: string;
  inventor: string;
  year: number;
  category: string;
}

export interface LandmarkFact {
  landmark: string;
  city: string;
  country: string;
  note: string;
}

export const SPORTS_EVENTS: readonly SportsEventFact[] = [
  { competition: "AFCON 1980", year: 1980, winner: "Nigeria (Super Eagles)", host: "Nigeria", note: "Nigeria defeated Algeria 3-0 at National Stadium Surulere, Lagos for its first AFCON crown." },
  { competition: "AFCON 1994", year: 1994, winner: "Nigeria (Super Eagles)", host: "Tunisia", note: "Emmanuel Amunike scored twice as Nigeria beat Zambia 2-1 in Tunis." },
  { competition: "AFCON 2013", year: 2013, winner: "Nigeria (Super Eagles)", host: "South Africa", note: "Sunday Mba's volley gave Stephen Keshi's Nigeria a 1-0 win over Burkina Faso." },
  { competition: "AFCON 2019", year: 2019, winner: "Algeria", host: "Egypt", note: "Baghdad Bounedjah's early strike beat Senegal 1-0 in Cairo." },
  { competition: "AFCON 2021", year: 2022, winner: "Senegal", host: "Cameroon", note: "Sadio Mane converted the decisive penalty against Egypt for Senegal's first AFCON title." },
  { competition: "AFCON 2023", year: 2024, winner: "Cote d'Ivoire", host: "Cote d'Ivoire", note: "Host nation Cote d'Ivoire rallied to defeat Nigeria 2-1 in Abidjan." },
  { competition: "Atlanta Olympic Men's Football", year: 1996, winner: "Nigeria U-23 Dream Team", host: "United States", note: "First African team to win Olympic football gold, beating Argentina 3-2." },
  { competition: "FIFA World Cup 1998", year: 1998, winner: "France", host: "France", note: "Zinedine Zidane scored twice in a 3-0 final win over Brazil in Paris." },
  { competition: "FIFA World Cup 2002", year: 2002, winner: "Brazil", host: "South Korea & Japan", note: "Ronaldo scored both goals in the 2-0 final against Germany for Brazil's 5th title." },
  { competition: "FIFA World Cup 2006", year: 2006, winner: "Italy", host: "Germany", note: "Italy beat France on penalties in Berlin for its 4th World Cup crown." },
  { competition: "FIFA World Cup 2010", year: 2010, winner: "Spain", host: "South Africa", note: "First FIFA World Cup hosted in Africa; Andres Iniesta scored the extra-time winner." },
  { competition: "FIFA World Cup 2014", year: 2014, winner: "Germany", host: "Brazil", note: "Mario Gotze struck in extra time to beat Argentina 1-0 at the Maracana." },
  { competition: "FIFA World Cup 2018", year: 2018, winner: "France", host: "Russia", note: "France beat Croatia 4-2 in Moscow with teenage Kylian Mbappe scoring in the final." },
  { competition: "FIFA World Cup 2022", year: 2022, winner: "Argentina", host: "Qatar", note: "Lionel Messi lifted Argentina's 3rd World Cup after a dramatic 3-3 final and shootout vs France." },
  { competition: "WAFCON (Women's AFCON) Record", year: 2018, winner: "Nigeria (Super Falcons)", host: "Ghana", note: "The Super Falcons are Africa's most decorated women's football team with 9+ WAFCON titles." },
  { competition: "2022 World Athletics 100m Hurdles", year: 2022, winner: "Tobi Amusan (Nigeria)", host: "Eugene, USA", note: "Set the women's 100m hurdles world record of 12.12 seconds in the semifinal." },
  { competition: "Atlanta 1996 Women's Long Jump", year: 1996, winner: "Chioma Ajunwa (Nigeria)", host: "United States", note: "Became Nigeria's first-ever individual Olympic gold medalist with a 7.12m leap." },
  { competition: "FIFA U-17 World Cup 2015", year: 2015, winner: "Nigeria (Golden Eaglets)", host: "Chile", note: "Victor Osimhen set the tournament goal record (10) as Nigeria won a record 5th U-17 crown." },
];

export const ARTS_WORKS: readonly ArtsWorkFact[] = [
  { title: "Zombie", creator: "Fela Anikulapo Kuti", medium: "Afrobeats & Nigerian Music", year: 1976, note: "Landmark Afrobeat album combining Yoruba percussion, horns, and bold social commentary." },
  { title: "Juju Music", creator: "King Sunny Ade", medium: "Afrobeats & Nigerian Music", year: 1982, note: "Brought Nigerian talking drums and pedal-steel juju guitar onto global stages." },
  { title: "African Giant", creator: "Burna Boy", medium: "Afrobeats & Nigerian Music", year: 2019, note: "Acclaimed Afro-fusion milestone followed by Grammy-winning Twice as Tall (2020)." },
  { title: "Made in Lagos", creator: "Wizkid", medium: "Afrobeats & Nigerian Music", year: 2020, note: "Featured 'Essence' with Tems, a breakthrough global Afrobeats anthem." },
  { title: "Timeless", creator: "Davido", medium: "Afrobeats & Nigerian Music", year: 2023, note: "Record-breaking Afrobeats studio album blending Amapiano, Highlife, and Afropop." },
  { title: "Rave & Roses", creator: "Rema", medium: "Afrobeats & Nigerian Music", year: 2022, note: "Home to 'Calm Down', which became the first African song to pass 1 billion Spotify streams." },
  { title: "Sweet Mother", creator: "Prince Nico Mbarga", medium: "Afrobeats & Nigerian Music", year: 1976, note: "One of Africa's best-selling highlife singles ever recorded." },
  { title: "Living in Bondage", creator: "Kenneth Nnebue", medium: "Nollywood & Cinema", year: 1992, note: "Igbo-language home-video thriller credited with igniting modern commercial Nollywood." },
  { title: "The Figurine (Araromire)", creator: "Kunle Afolayan", medium: "Nollywood & Cinema", year: 2009, note: "Celebrated New Nollywood psychological thriller that elevated theatrical production." },
  { title: "King of Boys", creator: "Kemi Adetiba", medium: "Nollywood & Cinema", year: 2018, note: "Hit Nigerian political crime drama starring Sola Sobowale as Eniola Salami." },
  { title: "Lionheart", creator: "Genevieve Nnaji", medium: "Nollywood & Cinema", year: 2018, note: "Became Netflix's first acquired Nigerian original feature film." },
  { title: "Anikulapo", creator: "Kunle Afolayan", medium: "Nollywood & Cinema", year: 2022, note: "Yoruba-language epic fantasy set in the historic Oyo Empire." },
  { title: "A Tribe Called Judah", creator: "Funke Akindele", medium: "Nollywood & Cinema", year: 2023, note: "First Nollywood film to cross ₦1 billion at the Nigerian box office." },
  { title: "Thriller", creator: "Michael Jackson", medium: "World Music", year: 1982, note: "Best-selling studio album of all time globally." },
  { title: "Mona Lisa", creator: "Leonardo da Vinci", medium: "Fine Arts & Architecture", year: 1503, note: "Renaissance portrait housed at the Louvre Museum in Paris." },
  { title: "The Starry Night", creator: "Vincent van Gogh", medium: "Fine Arts & Architecture", year: 1889, note: "Post-Impressionist oil painting depicting a swirling night sky in Saint-Remy." },
  { title: "Benin Royal Bronzes", creator: "Igun Eronmwon Guild of Benin", medium: "Fine Arts & Architecture", year: 1550, note: "Masterpieces of lost-wax brass casting from the Kingdom of Benin." },
  { title: "Tutu (Portrait of Adetutu Ademiluyi)", creator: "Ben Enwonwu", medium: "Fine Arts & Architecture", year: 1974, note: "Iconic Nigerian modernist painting often dubbed the 'African Mona Lisa'." },
];

export const INSTITUTIONS: readonly InstitutionFact[] = [
  { acronym: "CBN", fullName: "Central Bank of Nigeria", scope: "Nigeria", headquarters: "Abuja", mandate: "Monetary policy, Naira issuance, and banking system stability" },
  { acronym: "CAC", fullName: "Corporate Affairs Commission", scope: "Nigeria", headquarters: "Abuja", mandate: "Registration and regulation of companies and business names in Nigeria" },
  { acronym: "NGX", fullName: "Nigerian Exchange Group", scope: "Nigeria", headquarters: "Lagos", mandate: "Operates Nigeria's flagship capital market and stock exchange floor" },
  { acronym: "FIRS", fullName: "Federal Inland Revenue Service", scope: "Nigeria", headquarters: "Abuja", mandate: "Assessment and collection of federal taxes in Nigeria" },
  { acronym: "NAFDAC", fullName: "National Agency for Food and Drug Administration and Control", scope: "Nigeria", headquarters: "Abuja", mandate: "Regulates food, medicines, cosmetics, and packaged water safety" },
  { acronym: "INEC", fullName: "Independent National Electoral Commission", scope: "Nigeria", headquarters: "Abuja", mandate: "Organizes and oversees federal and state elections in Nigeria" },
  { acronym: "FRSC", fullName: "Federal Road Safety Corps", scope: "Nigeria", headquarters: "Abuja", mandate: "Highway safety enforcement and driver licensing in Nigeria" },
  { acronym: "NIBSS", fullName: "Nigeria Inter-Bank Settlement System", scope: "Nigeria", headquarters: "Lagos", mandate: "Operates NIP real-time interbank transfers and BVN infrastructure" },
  { acronym: "NASRDA", fullName: "National Space Research and Development Agency", scope: "Nigeria", headquarters: "Abuja", mandate: "Leads Nigeria's satellite and space technology programmes" },
  { acronym: "ECOWAS", fullName: "Economic Community of West African States", scope: "Africa", headquarters: "Abuja", mandate: "Regional economic integration and cooperation across West Africa" },
  { acronym: "AU", fullName: "African Union", scope: "Africa", headquarters: "Addis Ababa", mandate: "Continental unity, peace, and development across 55 African member states" },
  { acronym: "AfDB", fullName: "African Development Bank", scope: "Africa", headquarters: "Abidjan", mandate: "Finances infrastructure and poverty-reduction development across Africa" },
  { acronym: "UN", fullName: "United Nations", scope: "Global", headquarters: "New York City", mandate: "Maintains international peace, human rights, and multilateral cooperation" },
  { acronym: "WHO", fullName: "World Health Organization", scope: "Global", headquarters: "Geneva", mandate: "Directs and coordinates global public health initiatives" },
  { acronym: "UNESCO", fullName: "United Nations Educational, Scientific and Cultural Organization", scope: "Global", headquarters: "Paris", mandate: "Protects World Heritage sites and promotes education and science" },
  { acronym: "IMF", fullName: "International Monetary Fund", scope: "Global", headquarters: "Washington, D.C.", mandate: "Supports global macroeconomic stability and balance-of-payments lending" },
  { acronym: "WTO", fullName: "World Trade Organization", scope: "Global", headquarters: "Geneva", mandate: "Administers global trade agreements and resolves commercial disputes" },
  { acronym: "ICJ", fullName: "International Court of Justice", scope: "Global", headquarters: "The Hague", mandate: "Principal judicial organ of the United Nations settling state disputes" },
  { acronym: "FIFA", fullName: "Federation Internationale de Football Association", scope: "Global", headquarters: "Zurich", mandate: "International governing body of association football and the World Cup" },
  { acronym: "CAF", fullName: "Confederation of African Football", scope: "Africa", headquarters: "Cairo", mandate: "Governing body of African football and organizer of AFCON" },
];

export const INVENTIONS: readonly InventionFact[] = [
  { invention: "Movable-Type Printing Press", inventor: "Johannes Gutenberg", year: 1440, category: "Communication" },
  { invention: "Telephone", inventor: "Alexander Graham Bell", year: 1876, category: "Communication" },
  { invention: "Practical Incandescent Light Bulb", inventor: "Thomas Edison", year: 1879, category: "Energy" },
  { invention: "Alternating Current (AC) Induction Motor", inventor: "Nikola Tesla", year: 1887, category: "Energy" },
  { invention: "Powered Airplane", inventor: "Orville and Wilbur Wright", year: 1903, category: "Transport" },
  { invention: "Penicillin Antibiotic", inventor: "Alexander Fleming", year: 1928, category: "Medicine" },
  { invention: "World Wide Web (HTTP/HTML)", inventor: "Tim Berners-Lee", year: 1989, category: "Computing" },
  { invention: "Smallpox Vaccination", inventor: "Edward Jenner", year: 1796, category: "Medicine" },
  { invention: "Pasteurization", inventor: "Louis Pasteur", year: 1864, category: "Medicine" },
  { invention: "X-Rays", inventor: "Wilhelm Conrad Roentgen", year: 1895, category: "Physics & Medicine" },
  { invention: "Radio Wireless Telegraphy", inventor: "Guglielmo Marconi", year: 1895, category: "Communication" },
  { invention: "Three-Signal Traffic Light", inventor: "Garrett Morgan", year: 1923, category: "Transport" },
  { invention: "GPS Mathematical Satellite Modelling", inventor: "Gladys West", year: 1978, category: "Computing" },
  { invention: "Home Security Camera System", inventor: "Marie Van Brittan Brown", year: 1966, category: "Engineering" },
  { invention: "First Computer Compiler (COBOL pioneer)", inventor: "Grace Hopper", year: 1952, category: "Computing" },
  { invention: "First Published Computer Algorithm", inventor: "Ada Lovelace", year: 1843, category: "Computing" },
];

export const LANDMARKS: readonly LandmarkFact[] = [
  { landmark: "Great Pyramids of Giza", city: "Giza", country: "Egypt", note: "Oldest and sole surviving Wonder of the Ancient World" },
  { landmark: "Olumo Rock", city: "Abeokuta", country: "Nigeria", note: "Historic granite fortress overlooking the Egba capital" },
  { landmark: "Zuma Rock", city: "Madalla (near Abuja)", country: "Nigeria", note: "725-metre natural monolith depicted on Nigeria's ₦100 banknote" },
  { landmark: "Table Mountain", city: "Cape Town", country: "South Africa", note: "Iconic flat-topped plateau overlooking Table Bay" },
  { landmark: "Victoria Falls (Mosi-oa-Tunya)", city: "Livingstone / Victoria Falls", country: "Zambia / Zimbabwe", note: "The Smoke That Thunders on the Zambezi River" },
  { landmark: "Eiffel Tower", city: "Paris", country: "France", note: "Wrought-iron lattice tower built for the 1889 World's Fair" },
  { landmark: "Colosseum", city: "Rome", country: "Italy", note: "Largest ancient Roman amphitheatre ever built" },
  { landmark: "Taj Mahal", city: "Agra", country: "India", note: "Ivory-white marble mausoleum commissioned by Shah Jahan" },
  { landmark: "Great Wall of China", city: "Northern China", country: "China", note: "Ancient series of stone and earthen fortifications spanning thousands of kilometres" },
  { landmark: "Machu Picchu", city: "Cusco Region", country: "Peru", note: "15th-century Incan citadel perched high in the Andes" },
  { landmark: "Petra (The Rose City)", city: "Ma'an", country: "Jordan", note: "Nabataean archaeological city carved directly into rose-red cliffs" },
  { landmark: "Christ the Redeemer", city: "Rio de Janeiro", country: "Brazil", note: "Art Deco statue atop Mount Corcovado overlooking Guanabara Bay" },
  { landmark: "Sydney Opera House", city: "Sydney", country: "Australia", note: "Sail-shaped performing arts center designed by Jorn Utzon" },
  { landmark: "Statue of Liberty", city: "New York City", country: "United States", note: "Copper monument gifted by France and dedicated in 1886" },
  { landmark: "Burj Khalifa", city: "Dubai", country: "United Arab Emirates", note: "World's tallest skyscraper standing 828 metres tall" },
  { landmark: "Angkor Wat", city: "Siem Reap", country: "Cambodia", note: "Largest religious monument in the world, originally built in the 12th century" },
];
