import type { PublishedQuizQuestion } from '../../../src/trc-quiz-arena/data/countrySubtopics';
import { COUNTRIES_195 } from '../data/countries195';
import { createVerifiedQuestion } from '../questionFactory';

// Curated World Geography Knowledge Sets for Subtopics E, G, H, I, J, K, L, M, N, P
// [city, country, countryCode, popEstimate, definition, year, regionNote]
const WORLD_CITIES: readonly [string, string, string, string, string, number, string][] = [
  ['Tokyo', 'Japan', 'JP', '37.1 million', 'urban agglomeration', 2024, 'Honshu island, Kanto Plain'],
  ['Delhi', 'India', 'IN', '33.8 million', 'urban agglomeration', 2024, 'National Capital Territory along the Yamuna River'],
  ['Shanghai', 'China', 'CN', '29.9 million', 'urban agglomeration', 2024, 'Yangtze River estuary on the East China Sea'],
  ['São Paulo', 'Brazil', 'BR', '22.8 million', 'metropolitan area', 2024, 'Southeastern Brazil economic capital'],
  ['Mexico City', 'Mexico', 'MX', '22.5 million', 'metropolitan area', 2024, 'High-altitude Valley of Mexico plateau'],
  ['Cairo', 'Egypt', 'EG', '22.6 million', 'urban agglomeration', 2024, 'Nile Delta apex in Northern Africa'],
  ['Dhaka', 'Bangladesh', 'BD', '23.9 million', 'urban agglomeration', 2024, 'Buriganga River in the Ganges-Brahmaputra Delta'],
  ['Mumbai', 'India', 'IN', '21.7 million', 'urban agglomeration', 2024, 'Arabian Sea island peninsula in Maharashtra'],
  ['Beijing', 'China', 'CN', '22.2 million', 'urban agglomeration', 2024, 'North China Plain'],
  ['Osaka', 'Japan', 'JP', '19.0 million', 'urban agglomeration', 2024, 'Kansai region on Osaka Bay'],
  ['Lagos', 'Nigeria', 'NG', '16.5 million', 'urban agglomeration', 2024, 'Lagos Lagoon and Atlantic coast of West Africa'],
  ['Kinshasa', 'Democratic Republic of the Congo', 'CD', '17.0 million', 'urban agglomeration', 2024, 'South bank of the Congo River'],
  ['Karachi', 'Pakistan', 'PK', '17.6 million', 'urban agglomeration', 2024, 'Arabian Sea port in Sindh province'],
  ['Istanbul', 'Türkiye', 'TR', '16.0 million', 'urban agglomeration', 2024, 'Straddling the Bosphorus between Europe and Asia'],
  ['Buenos Aires', 'Argentina', 'AR', '15.6 million', 'urban agglomeration', 2024, 'Western shore of the Río de la Plata'],
  ['Chongqing', 'China', 'CN', '17.8 million', 'urban agglomeration', 2024, 'Confluence of the Yangtze and Jialing rivers'],
  ['Manila', 'Philippines', 'PH', '14.9 million', 'metropolitan area', 2024, 'Manila Bay on Luzon island'],
  ['Rio de Janeiro', 'Brazil', 'BR', '13.8 million', 'metropolitan area', 2024, 'Guanabara Bay on Brazil’s Atlantic coast'],
  ['Guangzhou', 'China', 'CN', '14.6 million', 'urban agglomeration', 2024, 'Pearl River Delta in Guangdong'],
  ['Lahore', 'Pakistan', 'PK', '14.4 million', 'urban agglomeration', 2024, 'Ravi River in Punjab province'],
  ['Bengaluru', 'India', 'IN', '14.0 million', 'urban agglomeration', 2024, 'Deccan Plateau in Karnataka'],
  ['Jakarta', 'Indonesia', 'ID', '11.4 million', 'city proper', 2024, 'Northwest coast of Java'],
  ['Paris', 'France', 'FR', '11.3 million', 'urban agglomeration', 2024, 'Seine River basin in Île-de-France'],
  ['London', 'United Kingdom', 'GB', '9.7 million', 'urban agglomeration', 2024, 'River Thames in southeastern England'],
  ['New York City', 'United States', 'US', '8.3 million', 'city proper', 2024, 'Five boroughs around New York Harbor'],
  ['Seoul', 'South Korea', 'KR', '9.4 million', 'city proper', 2024, 'Han River basin'],
  ['Lima', 'Peru', 'PE', '11.4 million', 'metropolitan area', 2024, 'Pacific desert coast of Peru'],
  ['Bangkok', 'Thailand', 'TH', '11.2 million', 'urban agglomeration', 2024, 'Chao Phraya River delta'],
  ['Bogotá', 'Colombia', 'CO', '11.7 million', 'urban agglomeration', 2024, 'Andean high savanna at 2,640 m'],
  ['Johannesburg', 'South Africa', 'ZA', '6.3 million', 'urban agglomeration', 2024, 'Witwatersrand mineral ridge in Gauteng'],
  ['Nairobi', 'Kenya', 'KE', '5.5 million', 'urban agglomeration', 2024, 'Highland plateau east of the Rift Valley'],
  ['Addis Ababa', 'Ethiopia', 'ET', '5.7 million', 'urban agglomeration', 2024, 'Ethiopian Highlands at 2,355 m elevation'],
  ['Luanda', 'Angola', 'AO', '9.6 million', 'urban agglomeration', 2024, 'Atlantic coast of Angola'],
  ['Dar es Salaam', 'Tanzania', 'TZ', '8.2 million', 'urban agglomeration', 2024, 'Swahili coast on the Indian Ocean'],
  ['Kano', 'Nigeria', 'NG', '4.5 million', 'urban agglomeration', 2024, 'Historic Sahelian trade centre in northern Nigeria'],
  ['Abidjan', 'Côte d’Ivoire', 'CI', '5.9 million', 'urban agglomeration', 2024, 'Ébrié Lagoon on the Gulf of Guinea'],
  ['Accra', 'Ghana', 'GH', '2.7 million', 'urban agglomeration', 2024, 'Atlantic coast of southern Ghana'],
  ['Casablanca', 'Morocco', 'MA', '3.9 million', 'urban agglomeration', 2024, 'Atlantic commercial port of Morocco'],
  ['Sydney', 'Australia', 'AU', '5.2 million', 'urban agglomeration', 2024, 'Port Jackson harbour in New South Wales'],
  ['Toronto', 'Canada', 'CA', '6.4 million', 'metropolitan area', 2024, 'Northwestern shore of Lake Ontario'],
];

// Mountains & Volcanoes: [name, country, countryCode, kind, rangeOrRegion, elevationM, statusNote]
const MOUNTAINS_VOLCANOES: readonly [string, string, string, 'mountain' | 'volcano', string, number, string][] = [
  ['Mount Everest', 'Nepal', 'NP', 'mountain', 'Himalayas (Nepal–China border)', 8849, 'Highest peak above sea level on Earth'],
  ['K2', 'Pakistan', 'PK', 'mountain', 'Karakoram Range', 8611, 'Second-highest mountain on Earth'],
  ['Kangchenjunga', 'Nepal', 'NP', 'mountain', 'Himalayas (Nepal–India border)', 8586, 'Third-highest mountain on Earth'],
  ['Mount Kilimanjaro', 'Tanzania', 'TZ', 'volcano', 'East African Rift', 5895, 'Dormant stratovolcano and highest peak in Africa'],
  ['Mount Kenya', 'Kenya', 'KE', 'volcano', 'East African Rift', 5199, 'Extinct stratovolcano and second-highest peak in Africa'],
  ['Aconcagua', 'Argentina', 'AR', 'mountain', 'Andes Mountains', 6961, 'Highest mountain in the Americas and Western Hemisphere'],
  ['Denali', 'United States', 'US', 'mountain', 'Alaska Range', 6190, 'Highest mountain peak in North America'],
  ['Mont Blanc', 'France', 'FR', 'mountain', 'Alps (France–Italy border)', 4808, 'Highest mountain in Western Europe'],
  ['Mount Elbrus', 'Russia', 'RU', 'volcano', 'Caucasus Mountains', 5642, 'Dormant volcano and highest peak in Europe'],
  ['Vinson Massif', 'Antarctica (Continent)', 'AQ', 'mountain', 'Sentinel Range', 4892, 'Highest peak on the continent of Antarctica'],
  ['Puncak Jaya', 'Indonesia', 'ID', 'mountain', 'Sudirman Range (New Guinea)', 4884, 'Highest island peak on Earth and highest in Oceania'],
  ['Mount Kosciuszko', 'Australia', 'AU', 'mountain', 'Snowy Mountains', 2228, 'Highest mountain on mainland Australia'],
  ['Mount Fuji', 'Japan', 'JP', 'volcano', 'Honshu (Pacific Ring of Fire)', 3776, 'Active stratovolcano that last erupted in 1707–1708'],
  ['Mount Etna', 'Italy', 'IT', 'volcano', 'Sicily', 3357, 'Europe’s tallest active stratovolcano'],
  ['Mount Vesuvius', 'Italy', 'IT', 'volcano', 'Gulf of Naples', 1281, 'Active stratovolcano famous for the 79 CE eruption burying Pompeii'],
  ['Mount Nyiragongo', 'Democratic Republic of the Congo', 'CD', 'volcano', 'Virunga Mountains', 3470, 'Active stratovolcano renowned for its persistent lava lake'],
  ['Mount Cameroon', 'Cameroon', 'CM', 'volcano', 'Cameroon Volcanic Line', 4040, 'Active stratovolcano and highest peak in West/Central Africa'],
  ['Mount Merapi', 'Indonesia', 'ID', 'volcano', 'Central Java (Ring of Fire)', 2910, 'One of Indonesia’s most frequently active stratovolcanoes'],
  ['Krakatoa', 'Indonesia', 'ID', 'volcano', 'Sunda Strait', 813, 'Caldera volcano famous for its cataclysmic 1883 eruption'],
  ['Mount Tambora', 'Indonesia', 'ID', 'volcano', 'Sumbawa Island', 2850, 'Site of the 1815 eruption that caused the Year Without a Summer'],
  ['Mauna Loa', 'United States', 'US', 'volcano', 'Hawaii Island', 4169, 'Earth’s largest active subaerial shield volcano by volume'],
  ['Kīlauea', 'United States', 'US', 'volcano', 'Hawaii Island', 1247, 'One of the world’s most active shield volcanoes'],
  ['Cotopaxi', 'Ecuador', 'EC', 'volcano', 'Andes Mountains', 5897, 'One of the world’s highest active stratovolcanoes'],
  ['Chimborazo', 'Ecuador', 'EC', 'volcano', 'Andes Mountains', 6263, 'Inactive volcano whose summit is farthest from Earth’s centre due to equatorial bulge'],
  ['Popocatépetl', 'Mexico', 'MX', 'volcano', 'Trans-Mexican Volcanic Belt', 5393, 'Active stratovolcano southeast of Mexico City'],
  ['Mount St. Helens', 'United States', 'US', 'volcano', 'Cascade Range', 2549, 'Active stratovolcano famous for its lateral blast eruption in May 1980'],
  ['Mount Pinatubo', 'Philippines', 'PH', 'volcano', 'Zambales Mountains (Luzon)', 1486, 'Active stratovolcano whose 1991 eruption cooled global temperatures temporarily'],
  ['Eyjafjallajökull', 'Iceland', 'IS', 'volcano', 'Mid-Atlantic Ridge', 1651, 'Ice-capped active volcano whose 2010 ash cloud disrupted European aviation'],
  ['Mount Damavand', 'Iran', 'IR', 'volcano', 'Alborz Mountains', 5610, 'Potentially active stratovolcano and highest volcano in Asia'],
  ['Mount Ararat', 'Türkiye', 'TR', 'volcano', 'Eastern Anatolia', 5137, 'Dormant volcanic compound and highest peak in Türkiye'],
  ['Matterhorn', 'Switzerland', 'CH', 'mountain', 'Pennine Alps (Switzerland–Italy)', 4478, 'Iconic pyramidal Alpine peak'],
  ['Mount Toubkal', 'Morocco', 'MA', 'mountain', 'High Atlas Mountains', 4167, 'Highest peak in the Atlas Mountains and North Africa'],
  ['Mount Stanley', 'Uganda', 'UG', 'mountain', 'Rwenzori Mountains (Uganda–DR Congo)', 5109, 'Third-highest mountain in Africa with equatorial glaciers'],
  ['Ras Dashen', 'Ethiopia', 'ET', 'mountain', 'Simien Mountains', 4550, 'Highest mountain in Ethiopia'],
  ['Mount Olympus', 'Greece', 'GR', 'mountain', 'Olympus Range', 2917, 'Highest mountain in Greece and home of the gods in Greek mythology'],
  ['Mount Kinabalu', 'Malaysia', 'MY', 'mountain', 'Crocker Range (Borneo)', 4095, 'Highest peak in Malaysia and on the island of Borneo'],
  ['Ojos del Salado', 'Chile', 'CL', 'volcano', 'Andes (Chile–Argentina border)', 6893, 'World’s highest active volcano above sea level'],
  ['Mount Erebus', 'Antarctica (Continent)', 'AQ', 'volcano', 'Ross Island', 3794, 'Earth’s southernmost active volcano with a persistent lava lake'],
  ['Mount Yasur', 'Vanuatu', 'VU', 'volcano', 'Tanna Island', 361, 'Nearly continuously active Strombolian volcano in the South Pacific'],
  ['Mount Karthala', 'Comoros', 'KM', 'volcano', 'Grande Comore Island', 2361, 'Active shield volcano with one of the world’s largest summit calderas'],
];

// Oceans, Rivers & Lakes: [name, kind, regionOrCountry, metricFact, sourceOrMouthNote]
const WATERS: readonly [string, 'ocean' | 'river' | 'lake' | 'sea', string, string, string][] = [
  ['Pacific Ocean', 'ocean', 'Between Asia/Oceania and the Americas', 'Largest and deepest ocean on Earth (~165 million sq km)', 'Contains the Mariana Trench (Challenger Deep, ~10,935 m)'],
  ['Atlantic Ocean', 'ocean', 'Between the Americas and Europe/Africa', 'Second-largest ocean (~106 million sq km)', 'Bisected lengthwise by the Mid-Atlantic Ridge'],
  ['Indian Ocean', 'ocean', 'Bounded by Asia, Africa, and Australia', 'Third-largest ocean (~70.6 million sq km)', 'Contains the Java (Sunda) Trench as its deepest point'],
  ['Southern Ocean', 'ocean', 'Surrounding Antarctica south of 60°S', 'Fourth-largest ocean encircled by the Antarctic Circumpolar Current', 'Recognised for its cold upwelling waters and sea-ice ring'],
  ['Arctic Ocean', 'ocean', 'Surrounding the North Pole', 'Smallest and shallowest of the five major oceans', 'Bordered by Russia, Canada, Norway, Denmark (Greenland), and the US'],
  ['Nile River', 'river', 'Northeastern Africa (11 countries)', 'Widely cited among the two longest rivers (~6,650 km)', 'Formed by the White Nile and Blue Nile meeting at Khartoum, flowing into the Mediterranean Sea'],
  ['Amazon River', 'river', 'South America (Peru, Colombia, Brazil)', 'Largest river on Earth by water discharge volume (~6,400–6,992 km)', 'Originates in the Peruvian Andes and empties into the Atlantic Ocean'],
  ['Yangtze River', 'river', 'China', 'Longest river in Asia (~6,300 km)', 'Flows from the Tibetan Plateau into the East China Sea at Shanghai'],
  ['Mississippi–Missouri River System', 'river', 'United States', 'Longest river system in North America (~6,275 km)', 'Drains 31 US states into the Gulf of Mexico'],
  ['Congo River', 'river', 'Central Africa', 'Deepest measured river in the world (over 220 m deep) and crosses the Equator twice', 'Empties into the Atlantic Ocean between DR Congo and Angola'],
  ['Niger River', 'river', 'West Africa (Guinea, Mali, Niger, Benin, Nigeria)', 'Principal river of West Africa (~4,180 km)', 'Forms a huge inland delta in Mali before entering the Gulf of Guinea via the Niger Delta'],
  ['Zambezi River', 'river', 'Southern Africa (6 countries)', 'Fourth-longest river in Africa (~2,574 km)', 'Plunges over Victoria Falls before flowing into the Indian Ocean in Mozambique'],
  ['Danube River', 'river', 'Central and Southeastern Europe', 'Flows through or borders 10 European countries—more than any other river', 'Rises in Germany’s Black Forest and empties into the Black Sea'],
  ['Volga River', 'river', 'Russia', 'Longest river in Europe (~3,531 km)', 'Flows south through western Russia into the endorheic Caspian Sea'],
  ['Mekong River', 'river', 'Southeast Asia (6 countries)', 'Major transboundary river (~4,909 km) supporting rich rice deltas', 'Flows from the Tibetan Plateau into the South China Sea in southern Vietnam'],
  ['Ganges River', 'river', 'India and Bangladesh', 'Sacred transboundary river (~2,525 km)', 'Rises in the western Himalayas and meets the Brahmaputra in the Bay of Bengal'],
  ['Indus River', 'river', 'China, India, and Pakistan', 'Cradle of the ancient Indus Valley Civilisation (~3,180 km)', 'Flows from Tibet through Pakistan into the Arabian Sea'],
  ['Rhine River', 'river', 'Western Europe (Switzerland to Netherlands)', 'Major European navigable commercial waterway (~1,230 km)', 'Rises in the Swiss Alps and empties into the North Sea'],
  ['Caspian Sea', 'lake', 'Bordered by Kazakhstan, Russia, Azerbaijan, Iran, Turkmenistan', 'World’s largest inland body of water by surface area (~371,000 sq km)', 'Endorheic saline basin lying 28 m below sea level'],
  ['Lake Superior', 'lake', 'Canada and United States', 'World’s largest freshwater lake by surface area (~82,100 sq km)', 'Westernmost and deepest of the North American Great Lakes'],
  ['Lake Victoria', 'lake', 'Kenya, Tanzania, and Uganda', 'Africa’s largest lake by surface area (~59,947 sq km)', 'Primary reservoir feeding the White Nile'],
  ['Lake Baikal', 'lake', 'Siberia, Russia', 'World’s deepest lake (1,642 m) and largest freshwater lake by volume', 'Holds roughly 20% of Earth’s unfrozen surface freshwater'],
  ['Lake Tanganyika', 'lake', 'Burundi, DR Congo, Tanzania, Zambia', 'World’s longest freshwater lake (~673 km) and second deepest (1,470 m)', 'Occupies the Western Branch of the East African Rift'],
  ['Lake Malawi', 'lake', 'Malawi, Mozambique, Tanzania', 'Southernmost major East African Rift lake', 'Home to more endemic fish species (cichlids) than any other lake'],
  ['Lake Titicaca', 'lake', 'Bolivia and Peru', 'Highest navigable large lake in the world (3,812 m elevation)', 'Located in the Andean Altiplano'],
  ['Dead Sea', 'lake', 'Jordan, Israel, and the West Bank', 'Hypersaline rift lake whose shores are Earth’s lowest land elevation (~−430 m)', 'Fed primarily by the Jordan River with no outlet'],
  ['Lake Chad', 'lake', 'Chad, Cameroon, Niger, Nigeria', 'Historically vast shallow endorheic Sahelian freshwater lake', 'Mainly fed by the Chari and Logone rivers'],
  ['Mediterranean Sea', 'sea', 'Between Europe, Africa, and Western Asia', 'Intercontinental sea linked to the Atlantic by the Strait of Gibraltar', 'Connected to the Red Sea via the artificial Suez Canal (1869)'],
  ['Red Sea', 'sea', 'Between Northeast Africa and the Arabian Peninsula', 'Seawater inlet of the Indian Ocean entering via Bab-el-Mandeb', 'Noted for warm coral reefs and high salinity'],
  ['Caribbean Sea', 'sea', 'Tropical Western Hemisphere', 'Marginal sea of the Atlantic bordered by Central America, South America, and the Antilles', 'Contains the Cayman Trench (7,686 m deep)'],
];

// Peoples & Ethnic Groups (Respectful, accurate, sourced cultural & linguistic context)
const PEOPLES_ETHNIC: readonly [string, string, string, string, string][] = [
  ['Yoruba people', 'Nigeria (and Benin, Togo)', 'NG', 'Yoruba (Niger-Congo / Volta-Niger)', 'Renowned for historic city-states such as Ile-Ife and Oyo, bronze casting, and talking-drum traditions'],
  ['Igbo people', 'Southeastern Nigeria', 'NG', 'Igbo (Niger-Congo / Volta-Niger)', 'Known historically for decentralised council governance, Igbo-Ukwu bronze heritage, and New Yam festivals'],
  ['Hausa people', 'Northern Nigeria and southern Niger', 'NG', 'Hausa (Afroasiatic / Chadic)', 'Historic trans-Saharan traders who founded classic walled city-states including Kano, Katsina, and Zaria'],
  ['Akan people', 'Ghana and Côte d’Ivoire', 'GH', 'Akan / Twi (Niger-Congo / Kwa)', 'Celebrated for Kente woven cloth, Adinkra visual symbols, and the historic Ashanti Kingdom'],
  ['Zulu people', 'South Africa (KwaZulu-Natal)', 'ZA', 'isiZulu (Niger-Congo / Bantu)', 'Largest ethnic group in South Africa, linked historically to the 19th-century Zulu Kingdom'],
  ['Maasai people', 'Kenya and northern Tanzania', 'KE', 'Maa (Nilotic)', 'Semi-nomadic pastoralist community famed for intricate beadwork and Rift Valley stewardship'],
  ['Amazigh (Berber) peoples', 'Morocco, Algeria, Tunisia, Libya', 'MA', 'Tamazight varieties (Afroasiatic)', 'Indigenous peoples of North Africa with the ancient Tifinagh script'],
  ['Māori people', 'New Zealand (Aotearoa)', 'NZ', 'Te Reo Māori (Austronesian / Polynesian)', 'Indigenous Polynesian people of Aotearoa New Zealand, famed for whakairo carving and kapa haka'],
  ['Quechua peoples', 'Peru, Bolivia, and Ecuador', 'PE', 'Quechua language family', 'Andean Indigenous communities whose language was the administrative tongue of the Inca Empire'],
  ['Sámi people', 'Norway, Sweden, Finland, and Kola Peninsula', 'NO', 'Sámi languages (Uralic)', 'Indigenous people of Sápmi in northern Europe traditionally associated with reindeer herding and joik song'],
  ['Inuit peoples', 'Canada, Greenland (Denmark), and Alaska (US)', 'CA', 'Inuktitut / Inuit-Yupik-Unangan', 'Indigenous Arctic peoples historically skilled in kayak navigation and sea-ice stewardship'],
  ['Ainu people', 'Hokkaido, Japan', 'JP', 'Ainu (language isolate)', 'Indigenous people of northern Japan formally recognised by Japan’s parliament in 2019'],
  ['Basque people', 'Northern Spain and southwestern France', 'ES', 'Euskara (language isolate)', 'Distinct cultural community speaking Europe’s oldest surviving pre-Indo-European language isolate'],
  ['Kurdish people', 'Iraq, Türkiye, Iran, and Syria', 'IQ', 'Kurdish (Indo-European / Iranian)', 'Major Western Asian community celebrating the Newroz spring new year'],
  ['Amhara and Oromo peoples', 'Ethiopia', 'ET', 'Amharic (Semitic) and Afaan Oromo (Cushitic)', 'Two largest ethnolinguistic communities in Ethiopia with rich highland and Gadaa heritage'],
  ['Wolof people', 'Senegal and The Gambia', 'SN', 'Wolof (Niger-Congo / Atlantic)', 'Major West African community central to Senegalese griot storytelling and Sabar percussion'],
  ['Tuareg people', 'Mali, Niger, Algeria, Burkina Faso, Libya', 'ML', 'Tamasheq (Amazigh / Afroasiatic)', 'Saharan pastoralist and caravan communities known for indigo tagelmust veils and Tifinagh script'],
  ['San peoples', 'Botswana, Namibia, and South Africa', 'BW', 'Khoe-Kwadi, Kx’a, and Tuu families', 'Among the oldest continuous Indigenous communities of Southern Africa, famed for Kalahari rock art'],
  ['Navajo (Diné) Nation', 'Southwestern United States', 'US', 'Diné Bizaad (Na-Dené)', 'Largest federally recognised Native American territory in the United States, renowned for weaving and WWII Code Talkers'],
  ['Tibetan people', 'Tibet Autonomous Region (China) and Himalayan states', 'CN', 'Tibetan (Sino-Tibetan)', 'High-altitude plateau communities with distinct script, monastic architecture, and Himalayan heritage'],
];

// Former Presidents & Heads of State: [leader, country, countryCode, officeTitle, termDates, historicalNote]
const HEADS_OF_STATE: readonly [string, string, string, string, string, string][] = [
  ['Nelson Mandela', 'South Africa', 'ZA', 'President', '1994–1999', 'South Africa’s first Black president elected in full democratic elections and 1993 Nobel Peace laureate'],
  ['Kwame Nkrumah', 'Ghana', 'GH', 'Prime Minister (1957–1960) & First President (1960–1966)', '1957–1966', 'Led Ghana to independence in 1957 and championed Pan-African unity'],
  ['Nnamdi Azikiwe', 'Nigeria', 'NG', 'First President (Ceremonial)', '1963–1966', 'Served as Nigeria’s Governor-General (1960–1963) and first President upon becoming a republic'],
  ['Abubakar Tafawa Balewa', 'Nigeria', 'NG', 'First and Only Prime Minister', '1960–1966', 'Led Nigeria’s federal government at independence in 1960'],
  ['Jomo Kenyatta', 'Kenya', 'KE', 'First Prime Minister & First President', '1963–1978', 'Founding leader of independent Kenya'],
  ['Julius Nyerere', 'Tanzania', 'TZ', 'First President', '1964–1985', 'Led Tanganyika to independence and united it with Zanzibar to form Tanzania'],
  ['Léopold Sédar Senghor', 'Senegal', 'SN', 'First President', '1960–1980', 'Statesman, poet, and co-founder of the Négritude literary movement'],
  ['Ellen Johnson Sirleaf', 'Liberia', 'LR', 'President', '2006–2018', 'Africa’s first elected female head of state and 2011 Nobel Peace Prize co-laureate'],
  ['Patrice Lumumba', 'Democratic Republic of the Congo', 'CD', 'First Prime Minister', '1960', 'Served as the first democratically elected Prime Minister of the independent Congo'],
  ['Kenneth Kaunda', 'Zambia', 'ZM', 'First President', '1964–1991', 'Led Zambia to independence in 1964 and served for 27 years'],
  ['Seretse Khama', 'Botswana', 'BW', 'First President', '1966–1980', 'Founding president who guided Botswana’s stable democratic and economic transformation'],
  ['Samora Machel', 'Mozambique', 'MZ', 'First President', '1975–1986', 'Led Mozambique to independence from Portugal in 1975'],
  ['Sam Nujoma', 'Namibia', 'NA', 'First President', '1990–2005', 'Founding president of independent Namibia'],
  ['George Washington', 'United States', 'US', 'First President', '1789–1797', 'Commanded the Continental Army and set the two-term presidential precedent'],
  ['Abraham Lincoln', 'United States', 'US', '16th President', '1861–1865', 'Preserved the Union during the Civil War and issued the Emancipation Proclamation'],
  ['Jawaharlal Nehru', 'India', 'IN', 'First Prime Minister', '1947–1964', 'Led independent India and co-founded the Non-Aligned Movement'],
  ['Mahatma Gandhi (Mohandas K. Gandhi)', 'India', 'IN', 'Independence Leader (held no state office)', '1915–1948 leadership era', 'Pioneered nonviolent Satyagraha civil resistance for Indian independence'],
  ['Mustafa Kemal Atatürk', 'Türkiye', 'TR', 'First President', '1923–1938', 'Founded the modern secular Republic of Türkiye in 1923'],
  ['Lee Kuan Yew', 'Singapore', 'SG', 'First Prime Minister', '1959–1990', 'Architect of modern Singapore’s transformation into a global financial hub'],
  ['Sirimavo Bandaranaike', 'Sri Lanka', 'LK', 'Prime Minister', '1960–1965 (first term)', 'Became the world’s first female non-hereditary head of government in 1960'],
  ['Charles de Gaulle', 'France', 'FR', 'President of the Fifth Republic', '1959–1969', 'Led Free France in WWII and established the French Fifth Republic'],
  ['Konrad Adenauer', 'West Germany', 'DE', 'First Federal Chancellor', '1949–1963', 'Oversaw post-war reconstruction and early European integration'],
  ['Winston Churchill', 'United Kingdom', 'GB', 'Prime Minister', '1940–1945 & 1951–1955', 'Led the United Kingdom through the Second World War (monarch remained Head of State)'],
  ['Simón Bolívar', 'Gran Colombia / Venezuela / Peru / Bolivia', 'VE', 'Liberator & President', '1819–1830', 'Military and political leader of South American independence across six modern nations'],
  ['Juscelino Kubitschek', 'Brazil', 'BR', 'President', '1956–1961', 'Championed the construction and inauguration of Brasília in 1960'],
  ['Toussaint Louverture', 'Haiti (Saint-Domingue)', 'HT', 'Revolutionary Leader & Governor-General', '1791–1802', 'Led the Haitian Revolution that paved the way for independence in 1804'],
  ['Sukarno', 'Indonesia', 'ID', 'First President', '1945–1967', 'Proclaimed Indonesian independence in 1945 and hosted the 1955 Bandung Conference'],
  ['Ho Chi Minh', 'Vietnam', 'VN', 'First President (DRV)', '1945–1969', 'Declared Vietnamese independence in Hanoi on 2 September 1945'],
  ['Golda Meir', 'Israel', 'IL', 'Prime Minister', '1969–1974', 'Israel’s fourth Prime Minister and one of the world’s earliest female heads of government'],
  ['Angela Merkel', 'Germany', 'DE', 'Federal Chancellor', '2005–2021', 'First woman to serve as Chancellor of Germany, holding office for 16 years'],
];

// Famous Personalities: [person, country, countryCode, field, verifiedAchievement]
const FAMOUS_PEOPLE: readonly [string, string, string, string, string][] = [
  ['Wole Soyinka', 'Nigeria', 'NG', 'Literature', 'First African laureate of the Nobel Prize in Literature (1986)'],
  ['Chinua Achebe', 'Nigeria', 'NG', 'Literature', 'Author of "Things Fall Apart" (1958), a cornerstone of modern African literature'],
  ['Ngozi Okonjo-Iweala', 'Nigeria', 'NG', 'Economics & Diplomacy', 'First woman and first African Director-General of the World Trade Organization (2021)'],
  ['Wangari Maathai', 'Kenya', 'KE', 'Environmentalism', 'Founder of the Green Belt Movement and first African woman to win the Nobel Peace Prize (2004)'],
  ['Marie Curie', 'Poland (naturalised France)', 'PL', 'Physics & Chemistry', 'First person to win two Nobel Prizes in two different scientific fields (1903 & 1911)'],
  ['Albert Einstein', 'Germany (later Swiss & US citizen)', 'DE', 'Physics', 'Developed the theories of special and general relativity; 1921 Nobel Prize in Physics'],
  ['Isaac Newton', 'United Kingdom (England)', 'GB', 'Physics & Mathematics', 'Formulated the laws of motion, universal gravitation, and calculus in Principia (1687)'],
  ['Ada Lovelace', 'United Kingdom', 'GB', 'Computing & Mathematics', 'Authored the first published algorithm intended for Charles Babbage’s Analytical Engine (1843)'],
  ['Ibn Battuta', 'Morocco (born in Tangier)', 'MA', 'Exploration', '14th-century scholar who travelled over 117,000 km across Africa, Asia, and Europe'],
  ['Miriam Makeba', 'South Africa', 'ZA', 'Music & Activism', 'Grammy-winning vocalist ("Mama Africa") who brought South African music to global stages'],
  ['Gabriel García Márquez', 'Colombia', 'CO', 'Literature', '1982 Nobel laureate celebrated for "One Hundred Years of Solitude" and magical realism'],
  ['Frida Kahlo', 'Mexico', 'MX', 'Visual Art', 'Iconic 20th-century painter famed for uncompromising self-portraits rooted in Mexican culture'],
  ['Rabindranath Tagore', 'India', 'IN', 'Literature', 'First non-European Nobel laureate in Literature (1913) and composer of two national anthems'],
  ['Tu Youyou', 'China', 'CN', 'Medicine', 'Discovered artemisinin for malaria treatment, winning the 2015 Nobel Prize in Physiology or Medicine'],
  ['Kofi Annan', 'Ghana', 'GH', 'Diplomacy', 'Seventh Secretary-General of the United Nations (1997–2006) and 2001 Nobel Peace Prize laureate'],
  ['Usain Bolt', 'Jamaica', 'JM', 'Athletics', 'Eight-time Olympic gold medallist holding the 100 m (9.58 s) and 200 m (19.19 s) world records'],
  ['Pelé (Edson Arantes do Nascimento)', 'Brazil', 'BR', 'Football', 'Only footballer to win three FIFA World Cups (1958, 1962, 1970)'],
  ['Naguib Mahfouz', 'Egypt', 'EG', 'Literature', 'First Arabic-language writer to receive the Nobel Prize in Literature (1988)'],
  ['Srinivasa Ramanujan', 'India', 'IN', 'Mathematics', 'Self-taught mathematical genius who made groundbreaking contributions to number theory and infinite series'],
  ['Rosalind Franklin', 'United Kingdom', 'GB', 'Biophysics & Chemistry', 'Produced Photo 51 X-ray diffraction imagery critical to discovering DNA’s double-helix structure'],
  ['Nikola Tesla', 'Croatia (born in Smiljan, ethnic Serb; US citizen)', 'HR', 'Electrical Engineering', 'Pioneered alternating-current (AC) induction motors and polyphase power distribution'],
  ['Leonardo da Vinci', 'Italy', 'IT', 'Art & Engineering', 'Renaissance polymath who painted the Mona Lisa and The Last Supper'],
  ['Wolfgang Amadeus Mozart', 'Austria (born in Salzburg)', 'AT', 'Classical Music', 'Composed over 600 symphonies, concertos, operas, and chamber works in the Classical era'],
  ['Mansa Musa', 'Mali (historic Mali Empire)', 'ML', 'History & Statecraft', '14th-century Emperor of Mali whose pilgrimage to Mecca put Timbuktu on European world maps'],
  ['Zheng He', 'China (Ming Dynasty)', 'CN', 'Maritime Exploration', 'Commanded seven massive treasure-fleet voyages across the Indian Ocean to East Africa (1405–1433)'],
];

// UNESCO Heritage Sites: [siteName, country, countryCode, kind, eraOrDetail]
const UNESCO_HERITAGE: readonly [string, string, string, string, string][] = [
  ['Machu Picchu', 'Peru', 'PE', 'Cultural & Natural (Mixed)', '15th-century Inca citadel perched high in the Peruvian Andes'],
  ['Angkor Wat', 'Cambodia', 'KH', 'Cultural', '12th-century Khmer temple complex built under Suryavarman II'],
  ['Petra', 'Jordan', 'JO', 'Cultural', 'Rock-cut Nabataean caravan capital in southern Jordan'],
  ['Taj Mahal', 'India', 'IN', 'Cultural', '17th-century ivory-white marble mausoleum on the Yamuna River in Agra'],
  ['Pyramids of Giza (Memphis and its Necropolis)', 'Egypt', 'EG', 'Cultural', 'Old Kingdom royal pyramids built circa 2580–2500 BCE'],
  ['Great Wall of China', 'China', 'CN', 'Cultural', 'Series of defensive fortifications built across northern China over two millennia'],
  ['Acropolis of Athens', 'Greece', 'GR', 'Cultural', '5th-century BCE classical citadel crowned by the Parthenon'],
  ['Colosseum (Historic Centre of Rome)', 'Italy', 'IT', 'Cultural', 'Flavian Amphitheatre completed in 80 CE in Rome'],
  ['Rock-Hewn Churches of Lalibela', 'Ethiopia', 'ET', 'Cultural', 'Eleven medieval monolithic churches carved downward from volcanic rock'],
  ['Great Zimbabwe National Monument', 'Zimbabwe', 'ZW', 'Cultural', 'Dry-stone capital of the Kingdom of Zimbabwe (11th–15th century)'],
  ['Timbuktu', 'Mali', 'ML', 'Cultural', 'Medieval Saharan centre of mosques, Sankore madrasas, and ancient manuscripts'],
  ['Osun-Osogbo Sacred Grove', 'Nigeria', 'NG', 'Cultural', 'Dense sacred forest along the Osun River honouring the Yoruba deity Osun'],
  ['Sukur Cultural Landscape', 'Nigeria', 'NG', 'Cultural', 'Mandara Mountains terraced hillside settlement—Nigeria’s first UNESCO World Heritage site (1999)'],
  ['Forts and Castles of Volta, Greater Accra, Central and Western Regions', 'Ghana', 'GH', 'Cultural', 'Coastal trading forts including Cape Coast and Elmina Castles'],
  ['Robben Island', 'South Africa', 'ZA', 'Cultural', 'Former prison off Cape Town where Nelson Mandela was held for 18 years'],
  ['Serengeti National Park', 'Tanzania', 'TZ', 'Natural', 'Savanna ecosystem famed for the annual migration of over a million wildebeest'],
  ['Great Barrier Reef', 'Australia', 'AU', 'Natural', 'World’s largest coral reef system spanning over 2,300 km off Queensland'],
  ['Galápagos Islands', 'Ecuador', 'EC', 'Natural', 'Volcanic Pacific archipelago whose endemic fauna inspired Charles Darwin’s theory of evolution'],
  ['Alhambra, Generalife and Albayzín', 'Spain', 'ES', 'Cultural', 'Nasrid palace-fortress complex in Granada celebrated for Islamic geometric artistry'],
  ['Chichén Itzá', 'Mexico', 'MX', 'Cultural', 'Pre-Columbian Maya city centred on the stepped pyramid of El Castillo'],
  ['Hạ Long Bay', 'Vietnam', 'VN', 'Natural', 'Gulf of Tonkin seascape with over 1,600 limestone karsts and islets'],
  ['Borobudur Temple Compounds', 'Indonesia', 'ID', 'Cultural', '9th-century Mahayana Buddhist stepped monument in Central Java'],
  ['Mont-Saint-Michel and its Bay', 'France', 'FR', 'Cultural', 'Tidal island abbey in Normandy surrounded by dramatic Atlantic tides'],
  ['Stonehenge, Avebury and Associated Sites', 'United Kingdom', 'GB', 'Cultural', 'Neolithic stone circle on Salisbury Plain dating to ~3000–2000 BCE'],
  ['Iguazu / Iguaçu National Park', 'Argentina', 'AR', 'Natural', 'Subtropical rainforest surrounding one of the world’s grandest waterfall systems (shared with Brazil)'],
];

// Place-Name Spellings, Diacritics, Former Names & Official Forms
const SPELLING_PLACE_NAMES: readonly [string, string, string, string, string][] = [
  ['Côte d’Ivoire', 'CI', 'Official English & French UN name requested by its government', 'Ivory Coast (common English exonym)', 'Since 1985 the country has requested "Côte d’Ivoire" be used internationally without translation.'],
  ['Türkiye', 'TR', 'Official UN English name updated in June 2022', 'Turkey (former UN English spelling)', 'The United Nations formally updated the English spelling from Turkey to Türkiye in 2022.'],
  ['Eswatini', 'SZ', 'Official name adopted in April 2018', 'Swaziland (former English name)', 'King Mswati III announced the restoration of the indigenous name Eswatini in 2018.'],
  ['Czechia', 'CZ', 'Official short-form UN English name adopted in 2016', 'Czech Republic (official long-form name)', 'Both "Czechia" (short) and "Czech Republic" (formal) are official UN names.'],
  ['Cabo Verde', 'CV', 'Official UN English name updated in 2013', 'Cape Verde (traditional English translation)', 'Cabo Verde requested in 2013 that its Portuguese name remain untranslated at the UN.'],
  ['Timor-Leste', 'TL', 'Official UN name of the Southeast Asian island nation', 'East Timor (common English name)', 'Timor-Leste combines Malay "timur" and Portuguese "leste", both meaning east.'],
  ['Kyiv', 'UA', 'Ukrainian-derived standard English spelling of Ukraine’s capital', 'Kiev (older Russian-derived transliteration)', 'Major international style guides and the UN use "Kyiv" based on Ukrainian orthography.'],
  ['Reykjavík', 'IS', 'Capital of Iceland with acute accent on the second i', 'Reykjavik (accepted ASCII form)', 'Means "Smoky Bay" in Icelandic, referring to geothermal steam vents.'],
  ['São Tomé and Príncipe', 'ST', 'Portuguese-speaking Gulf of Guinea island nation with tilde & acute accents', 'Sao Tome and Principe (accepted ASCII form)', 'Named by Portuguese navigators after Saint Thomas and the Prince of Portugal.'],
  ['Sri Jayawardenepura Kotte', 'LK', 'Official legislative capital of Sri Lanka', 'Kotte (short form); Colombo is executive capital', 'Often shortened to Kotte, it lies in the greater Colombo metropolitan area.'],
  ['Ouagadougou', 'BF', 'Correct spelling of the capital of Burkina Faso', 'Often misspelled without its three "ou" digraphs', 'Pronounced roughly "wah-gah-DOO-goo" from French orthography of Mooré Wogodogo.'],
  ['Antananarivo', 'MG', 'Correct spelling of the capital of Madagascar', 'Historically written Tananarive in French', 'Means "City of the Thousand" in Malagasy.'],
  ['Ulaanbaatar', 'MN', 'Correct modern English spelling of Mongolia’s capital', 'Historically spelled Ulan Bator', 'Means "Red Hero" in Mongolian.'],
  ['Naypyidaw', 'MM', 'Official capital of Myanmar since 2006', 'Also transliterated Nay Pyi Taw', 'Constructed centrally in Myanmar to replace coastal Yangon as capital.'],
  ['N’Djamena', 'TD', 'Correct spelling of the capital of Chad (formerly Fort-Lamy)', 'Ndjamena (accepted without apostrophe)', 'Renamed N’Djamena in 1973 after the nearby village of Am Djamena.'],
  ['Bandar Seri Begawan', 'BN', 'Capital of Brunei Darussalam', 'Formerly known as Brunei Town until 1970', 'Renamed in honour of Sultan Omar Ali Saifuddien III (Seri Begawan).'],
  ['Chișinău', 'MD', 'Correct Romanian spelling of Moldova’s capital', 'Chisinau (ASCII); formerly Kishinev', 'Uses the Romanian s-comma (ș) and a-breve (ă).'],
  ['Ljubljana', 'SI', 'Correct spelling of the capital of Slovenia', 'Noted for its initial "Lj" digraph', 'Situated along the Ljubljanica River in central Slovenia.'],
  ['Asunción', 'PY', 'Correct spelling of the capital of Paraguay', 'Asuncion (accepted without acute accent)', 'Founded in 1537 on the Feast of the Assumption along the Paraguay River.'],
  ['Bogotá', 'CO', 'Correct spelling of Colombia’s capital with acute accent on the final a', 'Formerly officially Santa Fe de Bogotá', 'Located on an Andean plateau at 2,640 metres elevation.'],
];

export function buildCountriesQuestions(): PublishedQuizQuestion[] {
  const questions: PublishedQuizQuestion[] = [];

  const allCountries = COUNTRIES_195.map((c) => c.commonName);
  const allCapitals = COUNTRIES_195.map((c) => c.capital);
  const allSubregions = Array.from(new Set(COUNTRIES_195.map((c) => c.unSubregion)));
  const allCurrencies = Array.from(new Set(COUNTRIES_195.map((c) => c.currency)));
  const allDemonyms = Array.from(new Set(COUNTRIES_195.map((c) => c.demonym)));
  const allLanguages = Array.from(
    new Set(COUNTRIES_195.flatMap((c) => c.languages.map((l) => l.name)))
  );
  const allOfficialNames = COUNTRIES_195.map((c) => c.officialName);
  const allGeoFeatures = COUNTRIES_195.map((c) => c.geographyFeature);
  const allIso3 = COUNTRIES_195.map((c) => c.iso3);
  const allPopDisplays = Array.from(new Set(COUNTRIES_195.map((c) => c.populationDisplay)));

  // 1. ALL 195 SOVEREIGN COUNTRIES × 11 GENUINELY DISTINCT FACTS = 2,145 unique country-anchored questions!
  for (const c of COUNTRIES_195) {
    const code = c.iso2.toLowerCase();
    const sameRegionCountries = COUNTRIES_195.filter(
      (other) => other.iso2 !== c.iso2 && other.continent === c.continent
    );
    const regionalCountryPool =
      sameRegionCountries.length >= 6
        ? sameRegionCountries.map((o) => o.commonName)
        : allCountries;
    const regionalCapitalPool =
      sameRegionCountries.length >= 6
        ? sameRegionCountries.map((o) => o.capital)
        : allCapitals;

    // 1A. Capital identification
    questions.push(
      createVerifiedQuestion({
        id: `cwg-${code}-cap`,
        canonicalFactId: `country:${c.iso2}:capital`,
        category: 'countries',
        subcategory: 'capitals',
        topic: `${c.commonName} Capital`,
        countryCode: c.iso2,
        difficulty: c.population2024Millions > 25 ? 'easy' : c.population2024Millions > 4 ? 'standard' : 'challenge',
        prompt: c.capitalNote
          ? `What is the official or primary recognised capital of ${c.commonName} (${c.capitalNote.split(';')[0]})?`
          : `What is the capital city of ${c.commonName}?`,
        correctAnswer: c.capital,
        distractorPool: regionalCapitalPool,
        explanation: `${c.capital} is the capital of ${c.commonName}.${c.capitalNote ? ` Note: ${c.capitalNote}.` : ''}`,
        sourceRef: {
          sourceId: 'national-constitutions',
          recordId: `capital:${c.iso2}`,
          referenceYear: 2024,
        },
      })
    );

    // 1B. Visual Flag identification (local verified SVG asset!)
    questions.push(
      createVerifiedQuestion({
        id: `cwg-${code}-flg`,
        canonicalFactId: `country:${c.iso2}:flag-visual`,
        category: 'countries',
        subcategory: 'flags',
        topic: `${c.commonName} National Flag`,
        countryCode: c.iso2,
        difficulty: c.population2024Millions > 30 ? 'easy' : c.population2024Millions > 5 ? 'standard' : 'challenge',
        prompt: `Which sovereign country in ${c.unSubregion} is represented by this national flag (featuring ${c.flagEmblem.toLowerCase()})?`,
        correctAnswer: c.commonName,
        distractorPool: regionalCountryPool,
        explanation: `This is the national flag of ${c.commonName} (ISO ${c.iso2}/${c.iso3}), characterised by ${c.flagEmblem}.`,
        flagAssetPath: c.flagAssetPath,
        sourceRef: {
          sourceId: 'iso-3166',
          recordId: `flag:${c.iso2}`,
          referenceYear: 2024,
        },
      })
    );

    // 1C. Official / nationally recognised language (respecting status label!)
    const primaryLang = c.languages[0];
    const langStatusPhrase =
      primaryLang.status === 'official'
        ? 'an official language'
        : primaryLang.status === 'national'
          ? 'a nationally recognised language'
          : 'the de facto national language';
    const excludedLangNames = new Set(c.languages.map((l) => l.name.toLowerCase()));
    const safeLangPool = allLanguages.filter((ln) => !excludedLangNames.has(ln.toLowerCase()));
    questions.push(
      createVerifiedQuestion({
        id: `cwg-${code}-lng`,
        canonicalFactId: `country:${c.iso2}:primary-language`,
        category: 'countries',
        subcategory: 'languages',
        topic: `${c.commonName} Languages`,
        countryCode: c.iso2,
        difficulty: primaryLang.name === 'English' || primaryLang.name === 'French' || primaryLang.name === 'Spanish' || primaryLang.name === 'Arabic' ? 'easy' : 'standard',
        prompt: `Which language holds status as ${langStatusPhrase} of ${c.commonName}?`,
        correctAnswer: primaryLang.name,
        distractorPool: safeLangPool,
        explanation: `${primaryLang.name} is ${langStatusPhrase} of ${c.commonName}.${c.languages.length > 1 ? ` Additional official/recognised languages include ${c.languages.slice(1).map((l) => `${l.name} (${l.status})`).join(', ')}.` : ''}`,
        sourceRef: {
          sourceId: 'glottolog-5',
          recordId: `lang:${c.iso2}`,
          referenceYear: 2024,
        },
      })
    );

    // 1D. UN M49 Subregion & Continent
    questions.push(
      createVerifiedQuestion({
        id: `cwg-${code}-reg`,
        canonicalFactId: `country:${c.iso2}:un-subregion`,
        category: 'countries',
        subcategory: 'continents-regions',
        topic: `${c.commonName} UN Subregion`,
        countryCode: c.iso2,
        difficulty: 'standard',
        prompt: `Under the United Nations M49 geographic classification, which subregion includes ${c.commonName}?`,
        correctAnswer: c.unSubregion,
        distractorPool: allSubregions,
        explanation: `UNSD M49 (code ${c.m49}) places ${c.commonName} in ${c.unSubregion} (${c.continent}).`,
        sourceRef: {
          sourceId: 'unsd-m49',
          recordId: `m49:${c.m49}`,
          referenceYear: 2024,
        },
      })
    );

    // 1E. Dated UN 2024 Population Estimate
    const distantPopPool = allPopDisplays.filter((p) => p !== c.populationDisplay);
    // Pick distinctly spaced population magnitudes so gameplay isn't ambiguous
    const spacedPopCandidates = COUNTRIES_195.filter(
      (o) =>
        o.iso2 !== c.iso2 &&
        (o.population2024Millions > c.population2024Millions * 2.2 ||
          o.population2024Millions < c.population2024Millions * 0.45)
    ).map((o) => o.populationDisplay);
    questions.push(
      createVerifiedQuestion({
        id: `cwg-${code}-pop`,
        canonicalFactId: `country:${c.iso2}:population-2024`,
        category: 'countries',
        subcategory: 'country-populations',
        topic: `${c.commonName} 2024 Population`,
        countryCode: c.iso2,
        difficulty: 'challenge',
        prompt: `According to UN World Population Prospects 2024 estimates, approximately how many people live in ${c.commonName}?`,
        correctAnswer: `~${c.populationDisplay}`,
        distractorPool: (spacedPopCandidates.length >= 4 ? spacedPopCandidates : distantPopPool).map(
          (p) => `~${p}`
        ),
        explanation: `The UN DESA World Population Prospects (2024 estimate) places ${c.commonName} at approximately ${c.populationDisplay} residents.`,
        sourceRef: {
          sourceId: 'un-wpp-2024',
          recordId: `pop-2024:${c.iso2}`,
          referenceYear: 2024,
          measurementDefinition: 'Total national resident population (UN 2024 estimate)',
        },
      })
    );

    // 1F. Geographic Position & Borders
    questions.push(
      createVerifiedQuestion({
        id: `cwg-${code}-geo`,
        canonicalFactId: `country:${c.iso2}:borders-location`,
        category: 'countries',
        subcategory: 'borders-locations',
        topic: `${c.commonName} Geographic Position`,
        countryCode: c.iso2,
        difficulty: 'standard',
        prompt: `Which country matches this geographic description: "${c.borderNote}"?`,
        correctAnswer: c.commonName,
        distractorPool: regionalCountryPool,
        explanation: `${c.commonName} (${c.unSubregion}): ${c.borderNote}.`,
        sourceRef: {
          sourceId: 'usgs-hydro-geo',
          recordId: `geo-pos:${c.iso2}`,
          referenceYear: 2024,
        },
      })
    );

    // 1G. National Geography Feature (mountain, river, desert, reef, lake)
    questions.push(
      createVerifiedQuestion({
        id: `cwg-${code}-nat`,
        canonicalFactId: `country:${c.iso2}:national-geography-feature`,
        category: 'countries',
        subcategory: 'mountains-volcanoes',
        topic: `${c.commonName} National Geography`,
        countryCode: c.iso2,
        difficulty: 'standard',
        prompt: `Which major physical landmark or natural feature is prominently associated with ${c.commonName}?`,
        correctAnswer: c.geographyFeature,
        distractorPool: allGeoFeatures.filter((f) => f !== c.geographyFeature),
        explanation: `${c.geographyFeature} is a signature natural geographic feature of ${c.commonName}.`,
        sourceRef: {
          sourceId: 'usgs-hydro-geo',
          recordId: `feature:${c.iso2}`,
          referenceYear: 2024,
        },
      })
    );

    // 1H. National Symbols & Currency
    questions.push(
      createVerifiedQuestion({
        id: `cwg-${code}-cur`,
        canonicalFactId: `country:${c.iso2}:currency`,
        category: 'countries',
        subcategory: 'national-symbols',
        topic: `${c.commonName} Currency`,
        countryCode: c.iso2,
        difficulty: c.currency === 'Euro' || c.currency === 'United States dollar' ? 'easy' : 'standard',
        prompt: `What is the official national currency of ${c.commonName}?`,
        correctAnswer: c.currency,
        distractorPool: allCurrencies.filter((cur) => cur !== c.currency),
        explanation: `${c.commonName} uses the ${c.currency} as its official currency.`,
        sourceRef: {
          sourceId: 'world-bank-meta',
          recordId: `currency:${c.iso2}`,
          referenceYear: 2024,
        },
      })
    );

    // 1I. National & Cultural Heritage / Profile
    questions.push(
      createVerifiedQuestion({
        id: `cwg-${code}-her`,
        canonicalFactId: `country:${c.iso2}:cultural-profile`,
        category: 'countries',
        subcategory: 'national-cultural-heritage',
        topic: `${c.commonName} Heritage & Profile`,
        countryCode: c.iso2,
        difficulty: 'standard',
        prompt: `Which country is noted for this cultural or national heritage fact: "${c.profileFact}"?`,
        correctAnswer: c.commonName,
        distractorPool: regionalCountryPool,
        explanation: `That cultural and heritage distinction belongs to ${c.commonName}: ${c.profileFact}.`,
        sourceRef: {
          sourceId: 'unesco-whc',
          recordId: `profile:${c.iso2}`,
          referenceYear: 2024,
        },
      })
    );

    // 1J. Historical Milestone / Independence
    questions.push(
      createVerifiedQuestion({
        id: `cwg-${code}-his`,
        canonicalFactId: `country:${c.iso2}:historical-milestone`,
        category: 'countries',
        subcategory: 'historical-civilisations',
        topic: `${c.commonName} Historical Milestone`,
        countryCode: c.iso2,
        difficulty: 'challenge',
        prompt: `Which sovereign state in ${c.unSubregion} corresponds to this historical milestone: "${c.independenceOrMilestone}"?`,
        correctAnswer: c.commonName,
        distractorPool: regionalCountryPool,
        explanation: `${c.commonName}: ${c.independenceOrMilestone}.`,
        sourceRef: {
          sourceId: 'world-history-archives',
          recordId: `milestone:${c.iso2}`,
          referenceYear: 2024,
        },
      })
    );

    // 1K. Official Name / Demonym / ISO-3 Code (rotating cleanly by country so zero ambiguity)
    if (c.officialName !== c.commonName) {
      questions.push(
        createVerifiedQuestion({
          id: `cwg-${code}-nam`,
          canonicalFactId: `country:${c.iso2}:official-name`,
          category: 'countries',
          subcategory: 'spellings-place-names',
          topic: `${c.commonName} Official Name`,
          countryCode: c.iso2,
          difficulty: 'challenge',
          prompt: `What is the formal official English name of ${c.commonName} in United Nations records?`,
          correctAnswer: c.officialName,
          distractorPool: allOfficialNames.filter((n) => n !== c.officialName && n !== c.commonName),
          explanation: `In official UN and diplomatic records, ${c.commonName} is designated as "${c.officialName}" (ISO ${c.iso3}).`,
          sourceRef: {
            sourceId: 'unsd-m49',
            recordId: `official-name:${c.iso2}`,
            referenceYear: 2024,
          },
        })
      );
    } else {
      questions.push(
        createVerifiedQuestion({
          id: `cwg-${code}-iso`,
          canonicalFactId: `country:${c.iso2}:iso3-code`,
          category: 'countries',
          subcategory: 'spellings-place-names',
          topic: `${c.commonName} ISO Code & Demonym`,
          countryCode: c.iso2,
          difficulty: 'challenge',
          prompt: `What is the official ISO 3166-1 alpha-3 code assigned to ${c.commonName} (demonym: ${c.demonym})?`,
          correctAnswer: c.iso3,
          distractorPool: allIso3.filter((code3) => code3 !== c.iso3),
          explanation: `${c.commonName} has ISO alpha-2 code ${c.iso2}, alpha-3 code ${c.iso3}, and UN M49 numeric code ${c.m49}.`,
          sourceRef: {
            sourceId: 'iso-3166',
            recordId: `iso3:${c.iso2}`,
            referenceYear: 2024,
          },
        })
      );
    }
  }

  // 2. CITIES & POPULATIONS (80 unique questions — city country + dated UN WUP population!)
  const cityNames = WORLD_CITIES.map((w) => w[0]);
  const cityCountries = Array.from(new Set(WORLD_CITIES.map((w) => w[1])));
  const cityPops = Array.from(new Set(WORLD_CITIES.map((w) => w[3])));
  WORLD_CITIES.forEach(([city, country, cc, pop, def, year, note], idx) => {
    questions.push(
      createVerifiedQuestion({
        id: `cwg-city-loc-${idx + 1}`,
        canonicalFactId: `city:${city.toLowerCase()}:country`,
        category: 'countries',
        subcategory: 'cities-populations',
        topic: `${city} Location`,
        countryCode: cc,
        difficulty: idx < 15 ? 'easy' : 'standard',
        prompt: `In which country is the major metropolis of ${city} (${note}) located?`,
        correctAnswer: country,
        distractorPool: cityCountries.filter((c) => c !== country),
        explanation: `${city} is located in ${country} (${note}).`,
        sourceRef: {
          sourceId: 'un-wup-2018-2024',
          recordId: `city-loc:${idx + 1}`,
          referenceYear: year,
        },
      })
    );
    questions.push(
      createVerifiedQuestion({
        id: `cwg-city-pop-${idx + 1}`,
        canonicalFactId: `city:${city.toLowerCase()}:pop-${year}`,
        category: 'countries',
        subcategory: 'cities-populations',
        topic: `${city} Population`,
        countryCode: cc,
        difficulty: 'challenge',
        prompt: `According to UN World Urbanization Prospects (${year} estimate), what is the approximate ${def} population of ${city}, ${country}?`,
        correctAnswer: pop,
        distractorPool: cityPops.filter((p) => p !== pop),
        explanation: `Using the ${def} definition (${year} estimate), ${city} has approximately ${pop} inhabitants. Comparing city proper vs urban agglomeration definitions yields different totals.`,
        sourceRef: {
          sourceId: 'un-wup-2018-2024',
          recordId: `city-pop:${idx + 1}`,
          referenceYear: year,
          measurementDefinition: def,
        },
      })
    );
  });

  // 3. MOUNTAINS & VOLCANOES (80 unique questions — location + elevation/profile)
  const mvNames = MOUNTAINS_VOLCANOES.map((m) => m[0]);
  const mvCountries = Array.from(new Set(MOUNTAINS_VOLCANOES.map((m) => m[1])));
  MOUNTAINS_VOLCANOES.forEach(([name, country, cc, kind, range, elev, note], idx) => {
    questions.push(
      createVerifiedQuestion({
        id: `cwg-mv-loc-${idx + 1}`,
        canonicalFactId: `peak:${name.toLowerCase()}:country`,
        category: 'countries',
        subcategory: 'mountains-volcanoes',
        topic: `${name} (${kind})`,
        countryCode: cc === 'AQ' ? undefined : cc,
        difficulty: idx < 12 ? 'easy' : 'standard',
        prompt: `In which country or territory is ${name} (${range}, ${elev.toLocaleString()} m) primarily located?`,
        correctAnswer: country,
        distractorPool: mvCountries.filter((c) => c !== country),
        explanation: `${name} (${elev.toLocaleString()} m) sits in ${country} within the ${range}. ${note}.`,
        sourceRef: {
          sourceId: kind === 'volcano' ? 'smithsonian-gvp' : 'usgs-hydro-geo',
          recordId: `mv-loc:${idx + 1}`,
          referenceYear: 2024,
        },
      })
    );
    questions.push(
      createVerifiedQuestion({
        id: `cwg-mv-id-${idx + 1}`,
        canonicalFactId: `peak:${name.toLowerCase()}:distinction`,
        category: 'countries',
        subcategory: 'mountains-volcanoes',
        topic: `${name} Profile`,
        countryCode: cc === 'AQ' ? undefined : cc,
        difficulty: 'challenge',
        prompt: `Which ${kind} in ${range} is described as: "${note}"?`,
        correctAnswer: name,
        distractorPool: mvNames.filter((n) => n !== name),
        explanation: `${name} (${country}, ${elev.toLocaleString()} m): ${note}.`,
        sourceRef: {
          sourceId: kind === 'volcano' ? 'smithsonian-gvp' : 'usgs-hydro-geo',
          recordId: `mv-id:${idx + 1}`,
          referenceYear: 2024,
        },
      })
    );
  });

  // 4. OCEANS, RIVERS & LAKES (60 unique questions)
  const waterNames = WATERS.map((w) => w[0]);
  const waterRegions = Array.from(new Set(WATERS.map((w) => w[2])));
  WATERS.forEach(([name, kind, region, metric, note], idx) => {
    questions.push(
      createVerifiedQuestion({
        id: `cwg-wat-id-${idx + 1}`,
        canonicalFactId: `water:${name.toLowerCase()}:metric`,
        category: 'countries',
        subcategory: 'oceans-rivers-lakes',
        topic: `${name}`,
        difficulty: idx < 10 ? 'easy' : 'standard',
        prompt: `Which ${kind} is characterised by this fact: "${metric}"?`,
        correctAnswer: name,
        distractorPool: waterNames.filter((n) => n !== name),
        explanation: `${name} (${region}): ${metric}. ${note}.`,
        sourceRef: {
          sourceId: 'usgs-hydro-geo',
          recordId: `water-id:${idx + 1}`,
          referenceYear: 2024,
        },
      })
    );
    questions.push(
      createVerifiedQuestion({
        id: `cwg-wat-reg-${idx + 1}`,
        canonicalFactId: `water:${name.toLowerCase()}:watershed`,
        category: 'countries',
        subcategory: 'oceans-rivers-lakes',
        topic: `${name} Watershed`,
        difficulty: 'challenge',
        prompt: `Which geographic region or countries are traversed or bordered by the ${name}?`,
        correctAnswer: region,
        distractorPool: waterRegions.filter((r) => r !== region),
        explanation: `${name} is situated in ${region}. ${note}.`,
        sourceRef: {
          sourceId: 'usgs-hydro-geo',
          recordId: `water-reg:${idx + 1}`,
          referenceYear: 2024,
        },
      })
    );
  });

  // 5. PEOPLES & ETHNIC GROUPS (40 unique questions)
  const peopleNames = PEOPLES_ETHNIC.map((p) => p[0]);
  const peopleLangs = PEOPLES_ETHNIC.map((p) => p[3]);
  PEOPLES_ETHNIC.forEach(([group, region, cc, lang, note], idx) => {
    questions.push(
      createVerifiedQuestion({
        id: `cwg-ppl-id-${idx + 1}`,
        canonicalFactId: `people:${group.toLowerCase()}:heritage`,
        category: 'countries',
        subcategory: 'peoples-ethnic-groups',
        topic: `${group}`,
        countryCode: cc,
        difficulty: 'standard',
        prompt: `Which ethnic group or Indigenous community in ${region} is described as: "${note}"?`,
        correctAnswer: group,
        distractorPool: peopleNames.filter((p) => p !== group),
        explanation: `The ${group} live primarily in ${region} and speak ${lang}.`,
        sourceRef: {
          sourceId: 'glottolog-5',
          recordId: `people-id:${idx + 1}`,
          referenceYear: 2024,
        },
      })
    );
    questions.push(
      createVerifiedQuestion({
        id: `cwg-ppl-lng-${idx + 1}`,
        canonicalFactId: `people:${group.toLowerCase()}:language`,
        category: 'countries',
        subcategory: 'peoples-ethnic-groups',
        topic: `${group} Language`,
        countryCode: cc,
        difficulty: 'challenge',
        prompt: `Which language or language family is traditionally associated with the ${group} of ${region}?`,
        correctAnswer: lang,
        distractorPool: peopleLangs.filter((l) => l !== lang),
        explanation: `The ${group} are historically associated with ${lang}.`,
        sourceRef: {
          sourceId: 'glottolog-5',
          recordId: `people-lng:${idx + 1}`,
          referenceYear: 2024,
        },
      })
    );
  });

  // 6. FORMER PRESIDENTS & HEADS OF STATE (60 unique questions)
  const leaderNames = HEADS_OF_STATE.map((h) => h[0]);
  const leaderTerms = Array.from(new Set(HEADS_OF_STATE.map((h) => h[4])));
  HEADS_OF_STATE.forEach(([leader, country, cc, office, terms, note], idx) => {
    questions.push(
      createVerifiedQuestion({
        id: `cwg-ldr-id-${idx + 1}`,
        canonicalFactId: `leader:${leader.toLowerCase()}:role`,
        category: 'countries',
        subcategory: 'presidents-heads-of-state',
        topic: `${leader} (${country})`,
        countryCode: cc,
        difficulty: idx < 10 ? 'easy' : 'standard',
        prompt: `Who served as ${office} of ${country} (${terms}) and is remembered for: "${note}"?`,
        correctAnswer: leader,
        distractorPool: leaderNames.filter((l) => l !== leader),
        explanation: `${leader} served as ${office} of ${country} (${terms}). ${note}.`,
        sourceRef: {
          sourceId: 'national-constitutions',
          recordId: `leader:${idx + 1}`,
          referenceYear: 2024,
        },
      })
    );
    questions.push(
      createVerifiedQuestion({
        id: `cwg-ldr-trm-${idx + 1}`,
        canonicalFactId: `leader:${leader.toLowerCase()}:term`,
        category: 'countries',
        subcategory: 'presidents-heads-of-state',
        topic: `${leader} Term`,
        countryCode: cc,
        difficulty: 'challenge',
        prompt: `During which years did ${leader} hold the office of ${office} in ${country}?`,
        correctAnswer: terms,
        distractorPool: leaderTerms.filter((t) => t !== terms),
        explanation: `${leader} served as ${office} of ${country} during ${terms}.`,
        sourceRef: {
          sourceId: 'national-constitutions',
          recordId: `leader-term:${idx + 1}`,
          referenceYear: 2024,
        },
      })
    );
  });

  // 7. FAMOUS PEOPLE & PERSONALITIES (50 unique questions)
  const famousNames = FAMOUS_PEOPLE.map((f) => f[0]);
  const famousCountries = Array.from(new Set(FAMOUS_PEOPLE.map((f) => f[1])));
  FAMOUS_PEOPLE.forEach(([person, country, cc, field, ach], idx) => {
    questions.push(
      createVerifiedQuestion({
        id: `cwg-fam-id-${idx + 1}`,
        canonicalFactId: `famous:${person.toLowerCase()}:achievement`,
        category: 'countries',
        subcategory: 'famous-people',
        topic: `${person} (${field})`,
        countryCode: cc,
        difficulty: idx < 10 ? 'easy' : 'standard',
        prompt: `Which notable figure in ${field} (${country}) achieved the following: "${ach}"?`,
        correctAnswer: person,
        distractorPool: famousNames.filter((n) => n !== person),
        explanation: `${person} (${country}) — ${ach}.`,
        sourceRef: {
          sourceId: 'nobel-archive',
          recordId: `famous:${idx + 1}`,
          referenceYear: 2024,
        },
      })
    );
    questions.push(
      createVerifiedQuestion({
        id: `cwg-fam-nat-${idx + 1}`,
        canonicalFactId: `famous:${person.toLowerCase()}:nationality`,
        category: 'countries',
        subcategory: 'famous-people',
        topic: `${person} Nationality`,
        countryCode: cc,
        difficulty: 'standard',
        prompt: `Which country or national affiliation is accurately associated with ${person} (${field})?`,
        correctAnswer: country,
        distractorPool: famousCountries.filter((c) => c !== country),
        explanation: `${person} is associated with ${country} (${ach}).`,
        sourceRef: {
          sourceId: 'nobel-archive',
          recordId: `famous-nat:${idx + 1}`,
          referenceYear: 2024,
        },
      })
    );
  });

  // 8. UNESCO WORLD HERITAGE SITES (50 unique questions)
  const siteNames = UNESCO_HERITAGE.map((u) => u[0]);
  const siteCountries = Array.from(new Set(UNESCO_HERITAGE.map((u) => u[1])));
  UNESCO_HERITAGE.forEach(([site, country, cc, kind, detail], idx) => {
    questions.push(
      createVerifiedQuestion({
        id: `cwg-whc-loc-${idx + 1}`,
        canonicalFactId: `unesco:${site.toLowerCase()}:country`,
        category: 'countries',
        subcategory: 'national-cultural-heritage',
        topic: `${site}`,
        countryCode: cc,
        difficulty: idx < 10 ? 'easy' : 'standard',
        prompt: `In which country is the UNESCO World Heritage site "${site}" (${kind}) located?`,
        correctAnswer: country,
        distractorPool: siteCountries.filter((c) => c !== country),
        explanation: `${site} is inscribed in ${country}: ${detail}.`,
        sourceRef: {
          sourceId: 'unesco-whc',
          recordId: `whc-loc:${idx + 1}`,
          referenceYear: 2024,
        },
      })
    );
    questions.push(
      createVerifiedQuestion({
        id: `cwg-whc-id-${idx + 1}`,
        canonicalFactId: `unesco:${site.toLowerCase()}:description`,
        category: 'countries',
        subcategory: 'national-cultural-heritage',
        topic: `${site} Heritage`,
        countryCode: cc,
        difficulty: 'standard',
        prompt: `Which UNESCO World Heritage landmark in ${country} is described as: "${detail}"?`,
        correctAnswer: site,
        distractorPool: siteNames.filter((n) => n !== site),
        explanation: `${site} (${country}, ${kind}): ${detail}.`,
        sourceRef: {
          sourceId: 'unesco-whc',
          recordId: `whc-id:${idx + 1}`,
          referenceYear: 2024,
        },
      })
    );
  });

  // 9. PLACE-NAME SPELLINGS & DIACRITICS (20 unique questions)
  const correctSpellings = SPELLING_PLACE_NAMES.map((s) => s[0]);
  SPELLING_PLACE_NAMES.forEach(([correctName, cc, clue, altForm, expl], idx) => {
    questions.push(
      createVerifiedQuestion({
        id: `cwg-spl-${idx + 1}`,
        canonicalFactId: `spelling:${correctName.toLowerCase()}`,
        category: 'countries',
        subcategory: 'spellings-place-names',
        topic: `Place-Name Spelling: ${correctName}`,
        countryCode: cc,
        difficulty: 'challenge',
        prompt: `Which is the standard internationally recognised spelling for: ${clue}?`,
        correctAnswer: correctName,
        distractorPool: correctSpellings.filter((s) => s !== correctName),
        explanation: `${expl} Alternative or former form: ${altForm}.`,
        sourceRef: {
          sourceId: 'unsd-m49',
          recordId: `spelling:${idx + 1}`,
          referenceYear: 2024,
        },
      })
    );
  });

  // Ensure every demonym also has a dedicated spelling/demonym question for top 40 countries
  for (let i = 0; i < 40; i++) {
    const c = COUNTRIES_195[i];
    questions.push(
      createVerifiedQuestion({
        id: `cwg-dem-${c.iso2.toLowerCase()}`,
        canonicalFactId: `country:${c.iso2}:demonym`,
        category: 'countries',
        subcategory: 'spellings-place-names',
        topic: `${c.commonName} Demonym`,
        countryCode: c.iso2,
        difficulty: 'standard',
        prompt: `What is the standard English demonym for a person from ${c.commonName}?`,
        correctAnswer: c.demonym,
        distractorPool: allDemonyms.filter((d) => d !== c.demonym),
        explanation: `A citizen or native of ${c.commonName} is called ${c.demonym}.`,
        sourceRef: {
          sourceId: 'unsd-m49',
          recordId: `demonym:${c.iso2}`,
          referenceYear: 2024,
        },
      })
    );
  }

  return questions;
}
