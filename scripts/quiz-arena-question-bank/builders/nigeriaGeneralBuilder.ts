import type { PublishedQuizQuestion } from '../../../src/trc-quiz-arena/data/countrySubtopics';
import { createVerifiedQuestion } from '../questionFactory';

// All 36 Nigerian States + FCT Abuja (37 records × 8 distinct facts = 296)
// [state, capital, slogan, geoZone, yearCreated, lgaCount, majorCityOrLandmark, economicOrCulturalFact]
type NigeriaStateTuple = [string, string, string, string, string, string, string, string];

const NIGERIA_STATES_37: readonly NigeriaStateTuple[] = [
  ['Abia','Umuahia','God’s Own State','South East','1991','17 LGAs','Aba (Ariaria International Market)','Renowned for indigenous leatherwork, footwear manufacturing, and garment craftsmanship'],
  ['Adamawa','Yola','Land of Beauty','North East','1991','21 LGAs','Sukur Cultural Landscape (UNESCO)','Home to Nigeria’s first UNESCO World Heritage Site atop the Mandara Mountains'],
  ['Akwa Ibom','Uyo','Land of Promise','South South','1987','31 LGAs','Godswill Akpabio International Stadium & Ibeno Beach','Major offshore oil producer famed for Afang and Edikang Ikong cuisine and Ibom Air'],
  ['Anambra','Awka','Light of the Nation','South East','1991','21 LGAs','Onitsha Main Market & Ogbunike Caves','Commercial powerhouse known for Nnewi automotive fabrication and Igbo-Ukwu bronzes'],
  ['Bauchi','Bauchi','Pearl of Tourism','North East','1976','20 LGAs','Yankari Game Reserve & Wikki Warm Springs','Houses West Africa’s premier wildlife sanctuary and Sir Abubakar Tafawa Balewa’s tomb'],
  ['Bayelsa','Yenagoa','Glory of All Lands','South South','1996','8 LGAs','Oloibiri Oil Well (1956)','Site of Nigeria’s very first commercial crude oil discovery in 1956'],
  ['Benue','Makurdi','Food Basket of the Nation','North Central','1976','23 LGAs','River Benue Bridge & Ushongo Hills','Leading producer of yams, soya beans, sesame, and citrus fruits'],
  ['Borno','Maiduguri','Home of Peace','North East','1976','27 LGAs','Lake Chad Basin & Shehu’s Palace','Historic heartland of the thousand-year Kanem–Bornu Empire and Kanuri culture'],
  ['Cross River','Calabar','The People’s Paradise','South South','1967 (South-Eastern)','18 LGAs','Obudu Mountain Resort & Calabar Carnival','Hosts Africa’s largest street carnival and the Cross River National Park rainforest'],
  ['Delta','Asaba','The Big Heart','South South','1991','25 LGAs','Warri Port & Nana Living History Museum','Multi-ethnic oil-rich state home to Urhobo, Anioma, Ijaw, Isoko, and Itsekiri peoples'],
  ['Ebonyi','Abakaliki','Salt of the Nation','South East','1996','13 LGAs','Okposi & Uburu Salt Lakes','Famous for Abakaliki rice cultivation, limestone, and lead-zinc mining'],
  ['Edo','Benin City','Heartbeat of the Nation','South South','1991','18 LGAs','Oba of Benin Palace & Igun Street Bronze Casters','Ancestral seat of the Benin Kingdom and its world-renowned cast bronze guild'],
  ['Ekiti','Ado-Ekiti','Land of Honour and Integrity','South West','1996','16 LGAs','Ikogosi Warm Springs Resort','Unique geothermal site where warm and cold natural springs meet side by side'],
  ['Enugu','Enugu','Coal City State','South East','1991','17 LGAs','Udi Hills & Ngwo Pine Forest','Former capital of the Eastern Region built around 20th-century Udi coal mines'],
  ['Gombe','Gombe','Jewel in the Savannah','North East','1996','11 LGAs','Tangale Peak & Dadin Kowa Dam','Commercial crossroads of the North East known for cotton, groundnuts, and gypsum'],
  ['Imo','Owerri','Eastern Heartland','South East','1976','27 LGAs','Oguta Lake & Mbari Cultural Centre','Celebrated for hospitality, high literacy, and palm-produce heritage'],
  ['Jigawa','Dutse','The New World','North West','1991','27 LGAs','Baturiya Wetlands Sanctuary','Major hub for hibiscus (zobo), gum arabic, sesame, and date palms'],
  ['Kaduna','Kaduna','Centre of Learning','North West','1967 (North-Central)','23 LGAs','Ahmadu Bello University Zaria & Kajuru Castle','Former capital of the Northern Region hosting top military and academic institutions'],
  ['Kano','Kano','Centre of Commerce','North West','1967','44 LGAs','Kurmi Market, Kofar Mata Dye Pits & Emir’s Palace','Nigeria’s highest LGA count and a millennium-old trans-Saharan trading metropolis'],
  ['Katsina','Katsina','Home of Hospitality','North West','1987','34 LGAs','Gobarau Minaret & Kusugu Well (Daura)','Houses the 15th-century Gobarau Minaret and legendary Daura Hausa origin site'],
  ['Kebbi','Birnin Kebbi','Land of Equity','North West','1991','21 LGAs','Argungu International Fishing Festival','Famed for rice farming and the UNESCO-listed Argungu Fishing and Cultural Festival'],
  ['Kogi','Lokoja','The Confluence State','North Central','1991','21 LGAs','Niger–Benue River Confluence & Mount Patti','Where Nigeria’s two greatest rivers meet and Lord Lugard’s colonial headquarters stood'],
  ['Kwara','Ilorin','State of Harmony','North Central','1967','16 LGAs','Owu Waterfalls & Esie Soapstone Museum','Home to Esie’s collection of over 800 ancient carved soapstone figures'],
  ['Lagos','Ikeja','Centre of Excellence','South West','1967','20 LGAs','Third Mainland Bridge, Lekki Conservation Centre & Victoria Island','West Africa’s largest commercial, tech, Afrobeats, and Nollywood metropolis'],
  ['Nasarawa','Lafia','Home of Solid Minerals','North Central','1996','13 LGAs','Farin Ruwa Waterfalls & Peperuwa Lake','Rich in lithium, barytes, salt, and gemstones bordering the FCT'],
  ['Niger','Minna','The Power State','North Central','1976','25 LGAs','Kainji, Shiroro & Jebba Hydroelectric Dams & Gurara Falls','Largest Nigerian state by land area (~76,363 km²) and hub of hydropower generation'],
  ['Ogun','Abeokuta','Gateway State','South West','1976','20 LGAs','Olumo Rock & Adire Kemta Market','Industrial manufacturing hub bordering Lagos and ancestral home of Wole Soyinka'],
  ['Ondo','Akure','Sunshine State','South West','1976','18 LGAs','Idanre Hills (UNESCO tentative) & Bitumen Belt','Nigeria’s leading cocoa-producing state with deep coastal bitumen deposits'],
  ['Osun','Osogbo','Land of Virtue','South West','1991','30 LGAs','Osun-Osogbo Sacred Grove (UNESCO) & Ile-Ife','Contains the UNESCO Osun-Osogbo Sacred Grove and ancestral Yoruba city of Ile-Ife'],
  ['Oyo','Ibadan','Pace Setter State','South West','1976','33 LGAs','University of Ibadan (1948), Cocoa House & Ado-Awaye Suspended Lake','Home to Nigeria’s first university, first TV station, and Africa’s only suspended lake'],
  ['Plateau','Jos','Home of Peace and Tourism','North Central','1976','17 LGAs','Shere Hills, Riyom Rock & Jos Wildlife Park','High-altitude temperate plateau famed for tin mining, Nok terracotta, and strawberries'],
  ['Rivers','Port Harcourt','Treasure Base of the Nation','South South','1967','23 LGAs','Bonny Island LNG Terminal & Port Harcourt Pleasure Park','Heart of Nigeria’s hydrocarbon refining, LNG exports, and Niger Delta river ports'],
  ['Sokoto','Sokoto','Seat of the Caliphate','North West','1976','23 LGAs','Sultan of Sokoto Palace & Hubbaren Shehu','Historic capital of the Sokoto Caliphate and major leather and onion producer'],
  ['Taraba','Jalingo','Nature’s Gift to the Nation','North East','1991','16 LGAs','Mambilla Plateau & Gashaka-Gumti National Park','Contains Chappal Waddi (2,419 m), Nigeria’s highest mountain peak, and highland tea farms'],
  ['Yobe','Damaturu','Pride of the Sahel','North East','1991','17 LGAs','Dufuna Canoe Site (8,000-year-old boat)','Site where Africa’s oldest known dugout canoe (c. 6000 BCE) was excavated'],
  ['Zamfara','Gusau','Farming is Our Pride','North West','1996','14 LGAs','Kuyambana Game Reserve','Known for gold mineral deposits, cotton, groundnuts, and livestock'],
  ['Federal Capital Territory (FCT)','Abuja','Centre of Unity','North Central','1976 (capital 1991)','6 Area Councils','Aso Rock, Zuma Rock Gateway & National Mosque/Christian Centre','Purpose-built federal capital planned by Kenzo Tange’s consortium'],
];

// Additional 225 verified Nigerian civic, historical, institutional, economic, natural & pioneer facts (225 × 6 = 1,350)
// [entity, domain, dateOrMetric, locationOrAffiliation, verifiedFact, significance]
type NigeriaFactTuple = [string, string, string, string, string, string];

const NIGERIA_FACTS: readonly NigeriaFactTuple[] = [
  // Civic, Constitutional & National Symbols (35)
  ['Nigerian Coat of Arms','National Symbol','Adopted 1960','Federal Republic of Nigeria','Features a black shield with a Y-shaped silver pall representing the Niger and Benue rivers','Supported by two white horses for dignity and topped by a red eagle for strength'],
  ['Nigerian National Flag','National Symbol','Designed 1959','Michael Taiwo Akinkunmi','Green-white-green vertical triband chosen from nearly 3,000 competition entries','Green symbolises natural wealth and agriculture; white symbolises peace and unity'],
  ['"Nigeria, We Hail Thee" (National Anthem)','National Symbol','1960–1978 & restored 2024','Lillian Jean Williams & Frances Berda','Original independence anthem reinstated as Nigeria’s official anthem in May 2024','Celebrates brotherhood across diverse tribes and tongues'],
  ['"Arise, O Compatriots"','National Symbol','1978–2024','Benedict Odiase (music) & 5 citizen lyricists','Served as Nigeria’s official national anthem for 46 years','Set to music by the Nigerian Police Band Director'],
  ['Nigerian National Pledge','Civic Oath','Introduced 1976','Prof. Felicia Adebola Adedoyin','Recited daily in Nigerian schools pledging faithfulness, loyalty, and honesty','Complements the national anthem in civic ceremonies'],
  ['Nigerian Naira (NGN / ₦)','National Currency','Introduced 1 January 1973','Central Bank of Nigeria (CBN)','Replaced the Nigerian Pound at a decimal rate of 2 Naira = 1 Pound (100 Kobo = 1 Naira)','Name coined by Chief Obafemi Awolowo from "Nigeria"'],
  ['1914 Amalgamation of Nigeria','Constitutional History','1 January 1914','Northern & Southern Protectorates','Joined the Northern and Southern Protectorates under Governor-General Frederick Lugard','Flora Shaw had coined the name "Nigeria" in an 1897 Times article'],
  ['1960 Independence Constitution','Constitutional History','1 October 1960','Parliamentary Federation','Established Nigeria as a sovereign federation with a Prime Minister and Governor-General','Composed initially of Northern, Western, and Eastern Regions'],
  ['1963 Republican Constitution','Constitutional History','1 October 1963','First Republic of Nigeria','Severed ties with the British Crown, making Nnamdi Azikiwe Nigeria’s first President','Added the Mid-Western Region as Nigeria’s fourth region'],
  ['1979 Presidential Constitution','Constitutional History','1 October 1979','Second Republic','Transitioned Nigeria from a Westminster parliamentary system to an executive presidency','Inaugurated Alhaji Shehu Shagari as Nigeria’s first executive president'],
  ['1999 Constitution of Nigeria','Constitutional History','29 May 1999','Fourth Republic','Restored uninterrupted multiparty democratic governance across 36 states and the FCT','Establishes a bicameral National Assembly of 109 Senators and 360 Representatives'],
  ['June 12 Democracy Day','Civic Holiday','12 June (official since 2018)','Honours M.K.O. Abiola (1993)','Commemorates the annulled 12 June 1993 presidential election widely judged Nigeria’s freest','Replaced May 29 as Nigeria’s official Democracy Day in 2018'],
  ['National Youth Service Corps (NYSC)','National Institution','22 May 1973','Established by Decree No. 24','Mandatory one-year national service deploying university and polytechnic graduates across states','Promotes post-war national integration and community development'],
  ['Central Bank of Nigeria (CBN)','Financial Institution','Founded 1958 (ops 1959)','Abuja (HQ)','Issues legal tender currency, maintains external reserves, and supervises Nigerian banks','Launched Africa’s first central bank digital currency (eNaira) in October 2021'],
  ['Nigerian Exchange Group (NGX)','Financial Institution','Founded 1960 (LSE)','Marina, Lagos','West Africa’s premier securities exchange listing telecoms, banks, and industrial giants','Demutualised from the Nigerian Stock Exchange into NGX Group in 2021'],
  ['NNPC Limited','Energy Institution','Founded 1977 / Limited 2022','Abuja','Nigeria’s national oil and gas company transitioned into a commercial entity under the PIA 2021','Manages joint ventures across upstream crude and natural gas assets'],
  ['Dangote Petroleum Refinery','Industrial Landmark','Commissioned 2023–2024','Ibeju-Lekki, Lagos','World’s largest single-train oil refinery with a capacity of 650,000 barrels per day','Transforms Nigeria from a net fuel importer into a regional refined-fuel exporter'],
  ['Nigeria LNG (NLNG)','Energy Landmark','Incorporated 1989','Bonny Island, Rivers State','Operates six liquefaction trains turning associated gas into export LNG and cooking LPG','Significantly reduced gas flaring across the Niger Delta'],
  ['Independent National Electoral Commission (INEC)','Civic Institution','Established 1998','Abuja','Conducts federal and state elections using BVAS biometric voter accreditation','Oversees voter registration across 176,000+ polling units nationwide'],
  ['Economic and Financial Crimes Commission (EFCC)','Civic Institution','Established 2003','Abuja (HQ)','Investigates and prosecutes financial fraud, money laundering, and economic crimes','Pioneered by founding chairman Nuhu Ribadu'],
  ['NAFDAC','Regulatory Agency','Established 1993','Abuja & Lagos','Regulates and safeguards food, drugs, cosmetics, and packaged water nationwide','Famously transformed by late Director-General Prof. Dora Akunyili against counterfeit drugs'],
  ['NCDMB & Local Content Act','Industrial Policy','2010','Yenagoa, Bayelsa','Mandates Nigerian engineering, fabrication, and workforce participation in oil and gas','Boosted indigenous Nigerian ownership of marine vessels and fabrication yards'],
  ['National Space Research and Development Agency (NASRDA)','Space Agency','Founded 1999','Abuja','Launched NigeriaSat-1 (2003), NigComSat-1R (2011), and NigeriaSat-2 Earth-observation satellites','Made Nigeria one of Africa’s earliest nations operating orbital satellites'],
  ['Nigerian Railway Corporation (NRC)','Transport Institution','Founded 1898 (Lagos–Ibadan)','Ebute Metta, Lagos','Operates modern standard-gauge corridors including Abuja–Kaduna and Lagos–Ibadan rail','Connects major urban centres and inland dry ports'],
  ['Supreme Court of Nigeria','Judicial Institution','Apex Court since 1963','Three Arms Zone, Abuja','Highest judicial authority in Nigeria interpreting constitutional and appellate disputes','Headed by the Chief Justice of Nigeria (CJN)'],
  ['Federal Character Principle','Constitutional Rule','Introduced 1979','Section 14(3) of Constitution','Mandates equitable representation of all Nigerian states in federal appointments and institutions','Designed to foster national unity across Nigeria’s 250+ ethnic groups'],
  ['Six Geopolitical Zones','Administrative Grouping','Adopted 1990s','North Central, NE, NW, SE, SS, SW','Groups Nigeria’s 36 states into six regional blocks for policy and political balancing','Commonly used in national planning, infrastructure, and civic representation'],
  ['Nigerian Armed Forces Remembrance Day','Civic Observance','15 January annually','Nationwide','Honours fallen Nigerian soldiers from World Wars, Civil War, and peacekeeping missions','Marks the date the Nigerian Civil War formally concluded in 1970'],
  ['ECOWAS ECOMOG Peacekeeping','Foreign Policy','1990–1999','Liberia & Sierra Leone','Nigeria led and funded West African regional peacekeeping restoring democratic peace','Demonstrated Nigeria’s longstanding "Big Brother" diplomatic role in West Africa'],
  ['Nigerian Technical Aid Corps (TAC)','Foreign Policy','Established 1987','Abuja (Ministry of Foreign Affairs)','Deploys skilled Nigerian doctors, teachers, and engineers to ACP developing nations','Widely praised as an effective instrument of South-South African diplomacy'],
  ['Nigerian National Honours (GCFR / GCON)','Civic Award','Established 1963','Presidency of Nigeria','Highest civilian honours: Grand Commander of the Order of the Federal Republic (GCFR)','Awarded for extraordinary national service and leadership'],
  ['OPEC Membership of Nigeria','Energy Diplomacy','Joined July 1971','Vienna / Abuja','Nigeria is Africa’s largest historic crude oil exporter and key OPEC member','Former Minister Rilwanu Lukman served as OPEC Secretary-General and President'],
  ['Lagos–Calabar & Trans-Saharan Corridors','Infrastructure','Major Transport Arteries','Federal Ministry of Works','Links coastal commercial ports and northern trade borders across West Africa','Expands continental AfCFTA logistics connectivity'],
  ['Nigerian Postal Service (NIPOST) & Postcodes','Civic Infrastructure','6-digit numeric codes','9 Regional Postal Zones','Lagos uses 100xxx, Abuja 900xxx, Kano 700xxx, Port Harcourt 500xxx','Standardises national mail and logistics addressing'],
  ['National Theatre, Iganmu','Cultural Monument','Completed 1976 (FESTAC ’77)','Surulere, Lagos','Iconic architectural landmark shaped like a military peaked cap built for FESTAC ’77','Recently renovated into a premier creative, film, and performing-arts hub'],

  // Nigerian Presidents, Leaders & Statespeople (30)
  ['Dr. Nnamdi Azikiwe (Zik of Africa)','Nigerian Leader','1963–1966','First President of Nigeria','Nationalist journalist and statesman who led NCNC and founded the University of Nigeria, Nsukka','Portrait graces the ₦500 banknote'],
  ['Sir Abubakar Tafawa Balewa','Nigerian Leader','1960–1966','First Prime Minister of Nigeria','Eloquent statesman from Bauchi who guided Nigeria into independence and the UN','Portrait appears on the ₦5 banknote'],
  ['Chief Obafemi Awolowo','Nigerian Leader','1954–1959 (Premier)','Premier of Western Region','Visionary planner of free primary education, WNTV, and Action Group federalist ideals','Portrait appears on the ₦100 banknote'],
  ['Sir Ahmadu Bello','Nigerian Leader','1954–1966 (Premier)','Premier of Northern Region','Modernised northern civil service, built Northern Nigerian Development Corporation, and ABU Zaria','Portrait appears on the ₦200 banknote'],
  ['General Yakubu Gowon','Nigerian Leader','1966–1975','Head of State','Preserved Nigerian unity, created the 12-state structure, NYSC, and co-founded ECOWAS','Championed the 3Rs: Reconciliation, Reconstruction, and Rehabilitation'],
  ['General Murtala Muhammed','Nigerian Leader','1975–1976','Head of State','Initiated the relocation of the federal capital to Abuja and created seven new states','Portrait appears on the ₦20 banknote and Lagos’s international airport bears his name'],
  ['Chief Olusegun Obasanjo','Nigerian Leader','1976–79 & 1999–2007','Military & Democratic President','Handed over power voluntarily in 1979 and led Fourth Republic GSM telecoms and debt-relief reforms','Secured $18 billion Paris Club debt cancellation in 2005'],
  ['Alhaji Shehu Shagari','Nigerian Leader','1979–1983','First Executive President','Led Nigeria’s Second Republic under the NPN and launched the Green Revolution farm policy','Advanced early construction of the Federal Capital Territory in Abuja'],
  ['Alhaji Umaru Musa Yar’Adua','Nigerian Leader','2007–2010','President of Nigeria','Champion of Rule of Law who brokered the 2009 Niger Delta Presidential Amnesty Programme','First Nigerian university graduate elected President'],
  ['Dr. Goodluck Ebele Jonathan','Nigerian Leader','2010–2015','President of Nigeria','Oversaw Nigeria’s 2014 GDP rebasing to Africa’s largest economy and conceded peacefully in 2015','Set a landmark democratic precedent in West African peaceful transfers of power'],
  ['Muhammadu Buhari','Nigerian Leader','1983–85 & 2015–2023','Military & Democratic President','First opposition candidate in Nigerian history to defeat an incumbent president at the polls','Completed major rail corridors, Second Niger Bridge, and signed the Petroleum Industry Act'],
  ['Bola Ahmed Tinubu','Nigerian Leader','Inaugurated 29 May 2023','President of Nigeria','Former two-term Governor of Lagos State (1999–2007) who expanded Lagos IGR and BRT transit','Enacted fuel subsidy removal and FX unification reforms upon assuming office'],
  ['Chief M.K.O. Abiola','Nigerian Statesman','1937–1998','Presumed Winner of 1993 Election','Philanthropist and publishing mogul who won the historic June 12, 1993 presidential poll','Posthumously awarded Nigeria’s highest honour, GCFR, in 2018'],
  ['Dr. Ngozi Okonjo-Iweala','Global Nigerian Leader','Born 1954','Director-General of the WTO','First woman and first African to lead the World Trade Organization (since 2021)','Twice served as Nigeria’s Finance Minister securing historic Paris Club debt relief'],
  ['Dr. Akinwumi Adesina','Global Nigerian Leader','Born 1960','President, African Development Bank','World Food Prize laureate (2017) who transformed Nigerian agriculture via e-wallet fertiliser reform','Leads the AfDB’s High 5 continental development agenda'],
  ['Amina J. Mohammed','Global Nigerian Leader','Born 1961','UN Deputy Secretary-General','Former Nigerian Environment Minister who helped craft the UN 2030 Sustainable Development Goals','Highest-ranking Nigerian diplomat at the United Nations'],
  ['Aliko Dangote','Nigerian Industrialist','Born 1957 (Kano)','Dangote Group','Built Africa’s largest cement, sugar, fertiliser, and petroleum refining industrial conglomerate','Ranked consistently as Africa’s wealthiest industrialist'],
  ['Tony Elumelu','Nigerian Business Leader','Born 1963','Heirs Holdings & UBA','Championed "Africapitalism" and committed $100 million via TEF to fund 10,000+ African entrepreneurs','Expanded United Bank for Africa across 20 African nations'],
  ['Prof. Wole Soyinka','Nigerian Laureate','Born 1934','1986 Nobel Prize in Literature','Author of Death and the King’s Horseman, The Lion and the Jewel, and Aké','First African awarded the Nobel Prize in Literature'],
  ['Chinua Achebe','Nigerian Literary Icon','1930–2013','Author of Things Fall Apart','Wrote the African Trilogy (Things Fall Apart, No Longer at Ease, Arrow of God)','Translated into over 50 languages as a cornerstone of world literature'],
  ['Chimamanda Ngozi Adichie','Nigerian Literary Icon','Born 1977','Purple Hibiscus & Half of a Yellow Sun','MacArthur Fellow and global voice on African storytelling ("The Danger of a Single Story")','Her novel Half of a Yellow Sun won the Orange Prize for Fiction'],
  ['Ben Okri','Nigerian Literary Icon','Born 1959','The Famished Road (1991)','Won the 1991 Booker Prize for his visionary tale of the abiku spirit-child Azaro','Master of African literary magic realism'],
  ['Buchi Emecheta','Nigerian Literary Icon','1944–2017','The Joys of Motherhood','Authored over 20 novels illuminating African women’s resilience, migration, and autonomy','Honoured with an OBE for services to literature'],
  ['Flora Nwapa','Nigerian Literary Icon','1931–1993','Efuru (1966)','First African woman to have a novel published internationally in English','Founded Tana Press, Africa’s first female-owned publishing house'],
  ['Dr. Stella Ameyo Adadevoh','Nigerian Medical Hero','1956–2014','First Consultants Hospital, Lagos','Identified and quarantined Nigeria’s index Ebola patient in July 2014 at the cost of her life','Credited with preventing a catastrophic Lagos Ebola epidemic'],
  ['Prof. Dora Akunyili','Nigerian Public Servant','1954–2014','NAFDAC & Federal Minister','Pharmacologist who slashed counterfeit medication rates in Nigeria from over 40% to under 10%','Survived an assassination attempt while defending public health'],
  ['Prof. Philip Emeagwali & Nigerian STEM Pioneers','Nigerian STEM','1989 Gordon Bell Prize','Computational Fluid Dynamics','Applied Connection Machine parallel computing to petroleum reservoir modelling','Symbol of Nigerian excellence in global engineering'],
  ['Dr. Bennet Omalu','Nigerian Medical Pioneer','Born 1968','Forensic Neuropathologist','First physician to identify and name Chronic Traumatic Encephalopathy (CTE) in NFL players','His discovery transformed concussion safety protocols across world sports'],
  ['Prof. Grace Alele-Williams','Nigerian Academic Pioneer','1932–2022','University of Benin','First Nigerian woman to earn a PhD and first female Vice-Chancellor of a Nigerian university','Championed modern mathematics curriculum reform across Africa'],
  ['Justice Aloma Mariam Mukhtar','Nigerian Legal Pioneer','Born 1944','Supreme Court of Nigeria','First female Chief Justice of Nigeria (2012–2014) and first woman on the Supreme Court bench','Shattered multiple glass ceilings across Northern and Federal judiciary'],

  // Nigerian Universities, Heritage, Nature & Culture (60)
  ['University of Ibadan (UI)','Higher Education','Founded 1948','Ibadan, Oyo State','Nigeria’s oldest university, originally established as University College Ibadan affiliated with London','Produced generations of African Nobel laureates, presidents, and scientists'],
  ['University of Nigeria, Nsukka (UNN)','Higher Education','Founded 1960','Nsukka, Enugu State','Nigeria’s first fully autonomous indigenous university founded by Dr. Nnamdi Azikiwe','Carries the motto "To Restore the Dignity of Man"'],
  ['Obafemi Awolowo University (OAU)','Higher Education','Founded 1961 (as Uni of Ife)','Ile-Ife, Osun State','Renowned for modernist tropical campus architecture designed by Arieh Sharon','Leading hub for engineering, pharmacy, law, and humanities'],
  ['Ahmadu Bello University (ABU)','Higher Education','Founded 1962','Zaria, Kaduna State','One of Sub-Saharan Africa’s largest universities by campus size and student enrolment','Anchor of Northern Nigerian research in agriculture, medicine, and architecture'],
  ['University of Lagos (UNILAG)','Higher Education','Founded 1962','Akoka, Lagos','Urban research flagship nicknamed "The University of First Choice and the Nation’s Pride"','Powers Lagos’s legal, business, engineering, and creative talent pipelines'],
  ['Yaba College of Technology (YABATECH)','Higher Education','Founded 1947','Yaba, Lagos','Nigeria’s oldest tertiary institution, predating the University of Ibadan by one year','Renowned for industrial art, design, and engineering diplomas'],
  ['Nigerian Law School','Professional Education','Established 1962','Bwari, Abuja & 6 Campuses','Provides mandatory vocational Bar training for all prospective Nigerian legal practitioners','Graduates are formally called to the Nigerian Bar by the Body of Benchers'],
  ['Sukur Cultural Landscape','UNESCO Heritage','Inscribed 1999','Madagali, Adamawa State','Dry-stone hilltop Hidi palace, paved causeways, and ancient iron-smelting furnaces','Nigeria’s first UNESCO World Heritage Site'],
  ['Osun-Osogbo Sacred Grove','UNESCO Heritage','Inscribed 2005','Osogbo, Osun State','Last intact primary sacred forest along the Osun River adorned with Susanne Wenger sculptures','Hosts the annual Osun-Osogbo Festival attracting global pilgrims'],
  ['Igbo-Ukwu Archaeological Site','Archaeological Heritage','c. 9th century CE','Anambra State','Excavated by Thurstan Shaw revealing intricate roped bronze pots and royal regalia','Earliest known lost-wax bronze casting tradition in West Africa'],
  ['Benin Moat (Iya)','Architectural Heritage','c. 800–1460 CE','Edo State','Massive interconnected earthen ramparts stretching over 16,000 kilometres in total network','Listed among the largest ancient earthwork projects ever constructed by humans'],
  ['Sungbo’s Eredo','Architectural Heritage','c. 9th–11th century CE','Ijebu-Ode, Ogun State','160-km-long monumental earthen ditch and rampart system up to 20 metres deep','Associated in Ijebu oral tradition with the wealthy noblewoman Bilikisu Sungbo'],
  ['Dufuna Canoe','Archaeological Heritage','c. 6000 BCE (~8,000 yrs)','Fune LGA, Yobe State','8.4-metre African mahogany dugout boat discovered in 1987 beneath Yobe River sediments','Oldest known watercraft in Africa and one of the oldest in the world'],
  ['Kano Ancient City Walls','Architectural Heritage','Begun c. 1095 CE','Kano State','14-kilometre earthen fortification pierced by historic gates like Kofar Mata and Kofar Nassarawa','Protected Kano’s medieval trans-Saharan commercial heart'],
  ['Gobarau Minaret','Architectural Heritage','c. 15th century','Katsina State','50-foot mud-brick tower once serving as both mosque minaret and desert watchtower','Enduring landmark of medieval Hausa Islamic scholarship'],
  ['Kajuru Castle','Landmark','Built 1981–1989','Kaduna State','Hilltop medieval-style granite fortress overlooking lush northern savannah valleys','Popular Nigerian weekend heritage and architectural destination'],
  ['Olumo Rock','Natural Landmark','137 metres high','Abeokuta, Ogun State','Massive granite outcrop that sheltered the Egba people during 19th-century Yoruba wars','Features natural caves, ancient shrines, and modern panoramic viewing elevators'],
  ['Zuma Rock','Natural Landmark','725 metres (300 m prominence)','Madalla, Niger State (near Abuja)','Iconic igneous monolith with a naturally weathered face-like silhouette','Depicted on the Nigerian ₦100 banknote as the Gateway to Abuja'],
  ['Aso Rock','Natural Landmark','400-metre monolith','Abuja, FCT','Towering granite inselberg overlooking the Presidential Complex, National Assembly, and Supreme Court','Gives Nigeria’s Presidential Villa its colloquial name'],
  ['Chappal Waddi','Natural Landmark','2,419 metres','Gashaka-Gumti, Taraba State','Highest mountain summit in Nigeria, rising along the Mambilla Plateau border with Cameroon','Also known locally as Gangirwal ("Mountain of Death")'],
  ['Yankari Game Reserve','Wildlife Sanctuary','Established 1956 (2,244 km²)','Bauchi State','Savannah reserve harbouring Nigeria’s largest surviving elephant herd and baboon troops','Famous for the crystal-clear 31°C Wikki Warm Spring'],
  ['Cross River National Park','Wildlife Sanctuary','Established 1991','Cross River State','Biodiverse Guinea-Congolian rainforest protecting the endangered Cross River gorilla','One of Africa’s oldest continuous tropical forest ecosystems'],
  ['Gashaka-Gumti National Park','Wildlife Sanctuary','6,731 km²','Taraba & Adamawa States','Nigeria’s largest national park spanning savannah, montane cloud forest, and Chappal Waddi','Shelters chimpanzees, leopards, and over 500 bird species'],
  ['Okomu National Park','Wildlife Sanctuary','Established 1999','Edo State','Protected lowland rainforest block sheltering forest elephants and white-throated monkeys','Features a 42-metre silk-cotton tree canopy observation tower'],
  ['Kainji Lake National Park','Wildlife Sanctuary','Established 1979','Niger & Kwara States','Nigeria’s very first National Park combining Borgu and Zugurma reserves beside Kainji Dam','Protects roan antelope, hippopotamus, and savannah wildlife'],
  ['Ikogosi Warm Springs','Natural Wonder','70°C source meeting cold stream','Ekiti State','Warm geothermal spring and cool mountain spring flow side by side before merging cleanly','Each stream preserves its thermal character up to their confluence'],
  ['Erin Ijesha (Olumirin) Waterfalls','Natural Wonder','7 cascading tiers','Oriade, Osun State','Seven-level mountain waterfall descending lush forested cliffs into cool pools','Believed to have been discovered around 1140 CE by a daughter of Oduduwa'],
  ['Ado-Awaye Suspended Lake (Iyake)','Natural Wonder','One of 2 in the world','Iseyin, Oyo State','Natural rock-basin lake perched atop Oke Ado hill above the Yoruba countryside','Recognised as Africa’s only natural suspended mountain lake'],
  ['Ogbunike Caves','Natural Landmark','317 descending steps','Oyi, Anambra State','Network of sandstone caverns linked by narrow tunnels and a flowing subterranean stream','Honoured annually during the Ime Ogbe heritage celebration'],
  ['Obudu Mountain Resort','Tourism Landmark','~1,576 m elevation','Obanliku, Cross River','Cool temperate mountain ranch featuring a canopy walkway and scenic winding highway','Hosts international mountain-running championships and eco-retreats'],
  ['River Niger','Major River','4,180 km total (~1,270 km in Nigeria)','Enters Kebbi to Niger Delta','West Africa’s principal river curving in a boomerang arc into Nigeria’s vast coastal delta','Gave Nigeria its name and powers Kainji and Jebba hydroelectric stations'],
  ['River Benue','Major River','1,400 km length','Adamawa through Benue to Lokoja','Principal tributary of the River Niger rising in northern Cameroon’s Adamawa Plateau','Joins the Niger at Lokoja in a visually distinct confluence'],
  ['Niger Delta Mangrove Ecosystem','Natural Region','~70,000 km²','South South Nigeria','Africa’s largest river delta and third-largest mangrove forest in the world','Rich in estuarine biodiversity, fisheries, and hydrocarbon basins'],
  ['Argungu International Fishing Festival','Cultural Festival','Originated 1934','Kebbi State','UNESCO-listed festival where thousands of fishermen dive into the Matan Fada River with gourds and bare nets','Celebrates historic peace between the Sokoto Caliphate and Kebbi Kingdom'],
  ['Durbar Festival (Hawan Sallah)','Cultural Festival','Eid al-Fitr & Eid al-Adha','Kano, Katsina, Zaria & Bida','Spectacular ceremonial procession of hundreds of regally caparisoned horsemen saluting the Emir','Traces roots to royal cavalry parades of northern emirates'],
  ['New Yam Festival (Iri Ji / Iwa Ji)','Cultural Festival','August–October annually','Igboland & Southern Nigeria','Thanksgiving celebration honouring the first harvest of the king of crops—yam—with masquerades','Unites communities home and abroad in gratitude and feasting'],
  ['Calabar Carnival','Cultural Festival','December annually (since 2004)','Calabar, Cross River','Month-long street spectacle of themed bands, feathers, samba rhythms, and choreography','Billed proudly as "Africa’s Biggest Street Party"'],
  ['Ofala Festival','Cultural Festival','October annually','Onitsha & Anambra Kingdoms','Royal public appearance of the Obi of Onitsha following spiritual retreat and thanksgiving','Showcases red-cap Ndichie chiefs and royal Egwu Ota drums'],
  ['Igbo Ukwu & Coral Regalia (Isiagu)','Traditional Attire','Igbo Heritage','South East Nigeria','Lion-head patterned velvet tunic paired with red okpu agu cap and beaded staff','Symbolises chieftaincy, celebration, and cultural pride'],
  ['Yoruba Aso Oke & Agbada','Traditional Attire','Handwoven Loom Cloth','South West Nigeria','Three-piece flowing Agbada or Iro & Buba woven on traditional narrow-strip looms in Iseyin','Indispensable ceremonial wear for weddings and royal installations'],
  ['Hausa Babban Riga & Zanna Bukar Cap','Traditional Attire','Northern Embroidery','Northern Nigeria','Lavishly hand-embroidered flowing robe paired with intricately patterned geometric caps','Iconic emblem of Sahelian dignity and craftsmanship'],
  ['Efik Onyonyo & Niger Delta George Wrapper','Traditional Attire','Coastal Heritage','South South Nigeria','Flowing Victorian-influenced Onyonyo gowns and richly embroidered Madras George wrappers','Paired with coral beads, bowler hats, and walking sticks in Delta ceremonies'],
  ['Adire Indigo Textile','Traditional Craft','Abeokuta & Ibadan','Ogun & Oyo States','Resist-dyed cotton cloth using cassava-paste (eleko) or raffia-tie (oniko) motifs in indigo','Revived globally by contemporary Nigerian luxury fashion designers'],
  ['Nigerian Jollof Rice','Nigerian Cuisine','West African Icon','Nationwide','Smoky long-grain parboiled rice braised in roasted tomato, red bell pepper (tatashe), and scotch bonnet reduction','Heart of the affectionate West African "Jollof Wars" debate'],
  ['Pounded Yam & Egusi Soup','Nigerian Cuisine','Classic Feast','Southern & Middle Belt','Smooth hand-pounded yam served with rich melon-seed stew simmered with leafy greens and assorted meats','Considered a pinnacle hospitality meal across Nigerian homes'],
  ['Suya & Kilishi','Nigerian Cuisine','Northern Street & Royal Fare','Nationwide (Hausa origin)','Skewered beef coated in roasted groundnut spice blend (yaji) and flame-grilled over charcoal','Ubiquitous night-time culinary favourite from Kano to Lagos'],
  ['Amala, Ewedu & Gbegiri (Abula)','Nigerian Cuisine','Yoruba Delicacy','Oyo & South West','Yam-flour swallow paired with silky jute-leaf soup, spiced bean stew, and fiery buka stew','Signature comfort dish of Ibadan and Lagos local bukas'],
  ['Banga Soup & Starch','Nigerian Cuisine','Niger Delta Heritage','Delta & Edo States','Fragrant palm-fruit extract stew seasoned with beletete, oburunbebe stick, and fresh catfish','Served traditionally with warm cassava starch or pounded yam'],
  ['Afang & Edikang Ikong Soups','Nigerian Cuisine','Efik/Ibibio Heritage','Cross River & Akwa Ibom','Nutrient-dense vegetable soups marrying waterleaf, okazi (afang), periwinkles, and dried seafood','Celebrated across Nigeria as prestige ceremonial delicacies'],
  ['Tuwo Shinkafa & Miyan Kuka','Nigerian Cuisine','Northern Classic','Northern Nigeria','Soft mashed rice swallow served with tangy baobab-leaf soup seasoned with dawadawa','Staple family dish across Kano, Sokoto, and Kaduna'],
  ['Nkwobi & Isi Ewu','Nigerian Cuisine','Igbo Delicacy','South East & Lounges','Spiced cow-foot or goat-head tossed in emulsified palm oil (ncha), potash, and utazi leaves','Popular evening delicacy served in traditional wooden mortars'],
  ['Akara & Pap (Ogi / Akamu)','Nigerian Cuisine','Classic Breakfast','Nationwide','Crispy deep-fried whipped black-eyed pea fritters served alongside warm fermented corn pudding','Iconic Saturday morning Nigerian breakfast staple'],
  ['Zobo & Kunu','Nigerian Beverages','Traditional Drinks','Nationwide','Spiced ruby hibiscus infusion (zobo) and smooth millet/tigernut drink (kunu aya)','Natural chilled refreshments popular at Nigerian gatherings'],
  ['Talking Drum (Gángan / Dùndún)','Traditional Instrument','Yoruba Percussion','South West Nigeria','Hourglass tension drum squeezed under the arm to mimic tonal human speech proverbs','Used in royal courts, praise poetry (oriki), and Afrobeats percussion'],
  ['Ogene (Twin Metal Gong)','Traditional Instrument','Igbo Percussion','South East Nigeria','Resonant iron double-bell played with a wooden striker anchoring highlife and masquerade rhythms','Iconic sound of Anambra and Enugu cultural ensembles'],
  ['Kakaki (Royal Trumpet)','Traditional Instrument','Northern Brass','Northern Emirates','Three-to-four-metre elongated metal ceremonial trumpet blown exclusively for Emirs and Sultans','Announces royal processions during Durbar festivals'],
  ['Igbo Masking (Ijele Masquerade)','UNESCO Intangible Heritage','Inscribed 2009','Anambra State','Towering multi-storey colourful cloth masquerade up to 4 metres tall requiring months of artistry','Recognised by UNESCO as a masterpiece of living cultural heritage'],
  ['Nsibidi Ideographic Script','Indigenous Writing','Pre-colonial Cross River','Efik, Ibibio & Igbo','Ancient geometric ideographic symbol system used for diplomacy, records, and textiles','Preserved through the Ekpe leopard society across southeastern Nigeria'],
  ['Ajami Literary Tradition','Indigenous Writing','17th–20th centuries','Northern Nigeria','Adaptation of Arabic script to write Hausa, Fulfulde, and Kanuri poetry, law, and history','Even appears historically on Nigerian banknotes alongside English'],
  ['Nigerian Pidgin (Naija)','Lingua Franca','100+ million speakers','Nationwide & Diaspora','Vibrant English-lexifier creole uniting Nigeria’s 500+ indigenous languages in commerce and media','Recognised with dedicated BBC News Pidgin broadcasting since 2017'],

  // Additional 100 Verified Nigerian Institutions, Cities, Sports, Economy & Milestones
  ['Lagos Port Complex (Apapa & Tin Can)','Maritime Economy','Handled >60% imports','Lagos State','Nigeria’s busiest container and bulk cargo maritime gateway along the Atlantic lagoon','Complemented recently by the deep-sea Lekki Port'],
  ['Lekki Deep Sea Port','Maritime Infrastructure','Opened 2023','Ibeju-Lekki, Lagos','Nigeria’s first fully automated deep-sea port capable of berthing mega-container vessels','Relieves congestion from historic Apapa corridors'],
  ['Second Niger Bridge','Transport Infrastructure','Opened 2023','Asaba–Onitsha Corridor','1.6-km modern six-lane highway bridge relieving decades of congestion on the 1965 Niger Bridge','Vital east-west commercial artery across the River Niger'],
  ['Third Mainland Bridge','Transport Infrastructure','Opened 1990 (11.8 km)','Lagos Lagoon','One of Africa’s longest highway bridges linking Lagos Island directly to the Mainland','Carries hundreds of thousands of daily commuters across the lagoon'],
  ['Kainji Hydroelectric Dam','Energy Infrastructure','Commissioned 1968','Niger State','Nigeria’s oldest major hydroelectric power station across the River Niger (760 MW capacity)','Created the 136-km-long Kainji Lake reservoir'],
  ['Murtala Muhammed International Airport (LOS)','Aviation Hub','Opened 1979 (MMIA)','Ikeja, Lagos','Nigeria’s busiest international aviation gateway connecting West Africa worldwide','Named after former Head of State General Murtala Muhammed'],
  ['Nnamdi Azikiwe International Airport (ABV)','Aviation Hub','Opened 2000','Abuja, FCT','Primary diplomatic and domestic aviation hub serving Nigeria’s federal capital','Features a modern Chinese-built international terminal'],
  ['Abuja Light Rail','Urban Transit','Opened 2018','FCT Abuja','First rapid metro rail system in West Africa connecting Nnamdi Azikiwe Airport to city centre','Provides rail interchange with the Abuja–Kaduna corridor'],
  ['Lagos Blue & Red Rail Lines','Urban Transit','2023 & 2024','Lagos State (LAMATA)','Electrified intra-city rapid transit rail linking Marina, Mile 2, Agbado, and Oyingbo','Transforms daily commuting across Africa’s largest megacity'],
  ['Lagos Bus Rapid Transit (BRT)','Urban Transit','Launched March 2008','Lagos State','Sub-Saharan Africa’s first dedicated-lane Bus Rapid Transit public transport corridor','Carries hundreds of thousands of commuters daily across Ikorodu Road'],
  ['Cocoa House, Ibadan','Architectural Landmark','Completed 1965 (26 storeys)','Dugbe, Ibadan','Once the tallest skyscraper in tropical Africa, funded entirely by Western Region cocoa revenues','Iconic symbol of Chief Obafemi Awolowo’s regional economic model'],
  ['NECOM House (NITEL Tower)','Architectural Landmark','Completed 1979 (160 m)','Marina, Lagos','Tallest building in West Africa for decades, crowned by a distinctive lighthouse communications spire','Landmark of the Lagos Island financial skyline'],
  ['National Mosque, Abuja','Architectural Landmark','Completed 1984','Central Business District, Abuja','Golden-domed mosque with four towering minarets open to visitors outside prayer hours','Architectural counterpart to the National Christian Centre'],
  ['National Christian Centre, Abuja','Architectural Landmark','Completed 2005','Central Business District, Abuja','Neo-Gothic interdenominational cathedral featuring a rotating altar and soaring arches','Major civic and religious landmark of the federal capital'],
  ['Kano Groundnut Pyramids','Economic History','1912–1970s','Kano State','Iconic towering triangular stacks of thousands of groundnut sacks awaiting rail export to Lagos','Symbolised Northern Nigeria’s agricultural boom before the oil era'],
  ['Enugu Coal Mining Heritage','Economic History','Discovered 1909','Udi Ridge, Enugu','Coal deposits sparked the founding of Enugu and construction of the Eastern Railway to Port Harcourt','Powered early Nigerian steam locomotives and electricity'],
  ['Jos Tin Mining Plateau','Economic History','Early 20th century','Plateau State','Alluvial cassiterite tin deposits transformed Jos into a cosmopolitan mining town','Excavations inadvertently unearthed the first ancient Nok terracotta sculptures'],
  ['Onitsha Main Market','Commercial Hub','Rebuilt 1955','Anambra State','One of the largest open-air wholesale trading markets in West Africa beside the River Niger','Distributes goods across southeastern, northern, and central African corridors'],
  ['Ariaria International Market','Commercial Hub','Established 1976','Aba, Abia State','Nicknamed the "China of Africa" for thousands of artisanal leather shoe and garment workshops','Supplies handmade footwear across West and Central Africa'],
  ['Alaba International Market','Commercial Hub','Established 1978','Ojo, Lagos','West Africa’s largest electronics, audio equipment, and home-entertainment wholesale market','Played a foundational role in financing and distributing early Nollywood video films'],
  ['Computer Village, Ikeja','Commercial Hub','Grew 1990s–present','Ikeja, Lagos','Africa’s largest ICT hardware, smartphone, and computer repair marketplace','Generates billions of Naira in annual tech retail and repairs'],
  ['Yabacon Valley','Tech Ecosystem','Emerged 2011 (CcHUB)','Yaba, Lagos','Nigeria’s pioneering startup cluster anchored by Co-Creation Hub, UNILAG, and YABATECH','Incubated early fintech, edtech, and health-tech founders'],
  ['Nigeria Telecommunications Revolution (GSM)','Economic Milestone','August 2001','NCC Spectrum Auction','Licensing of Econet and MTN expanded Nigerian phone lines from under 500,000 to 200M+','Catalysed mobile banking, fintech, and digital media'],
  ['NIBSS Instant Payment (NIP)','Fintech Infrastructure','Launched 2011','Lagos (CBN / Banks)','Real-time interbank account-to-account transfer rails processing billions of instant transfers yearly','Ranked among the world’s fastest-growing real-time payment networks'],
  ['Nigeria’s 250+ Ethnic Groups & 500+ Languages','Demographics','SIL / Ethnologue','Nationwide','Hausa, Yoruba, and Igbo are the three largest ethnic groups alongside Fulani, Ijaw, Kanuri, Tiv, Edo, and Efik','Makes Nigeria Africa’s most populous and linguistically diverse nation'],
  ['Nigerian Super Eagles — 1994 Golden Era','Nigerian Sports','AFCON 1994 & FIFA #5','Tunis & USA ’94','Won AFCON 1994 and reached #5 in the FIFA World Rankings, highest ever by an African team','Featured legends Rashidi Yekini, Jay-Jay Okocha, Sunday Oliseh, and Finidi George'],
  ['Dream Team — Atlanta 1996 Olympic Gold','Nigerian Sports','3 August 1996','Athens, Georgia (USA)','Nigeria U-23 football team beat Brazil and Argentina to win Africa’s first Olympic football gold','Captained by Nwankwo Kanu with Emmanuel Amuneke scoring the dramatic winner'],
  ['Super Falcons — Record WAFCON Champions','Nigerian Sports','9+ Continental Titles','Africa’s Women’s Football','Most decorated women’s national football team in African history and perennial World Cup qualifiers','Led across eras by Perpetua Nkwocha, Mercy Akide, and Asisat Oshoala'],
  ['Chioma Ajunwa — First Individual Olympic Gold','Nigerian Sports','2 August 1996','Atlanta Olympics (7.12 m)','Became Nigeria’s first individual Olympic gold medallist by winning the women’s long jump','Also played football for the Super Falcons at the 1991 Women’s World Cup'],
  ['Tobi Amusan — 100m Hurdles World Record','Nigerian Sports','24 July 2022 (12.12 s)','Eugene, Oregon','Shattered the women’s 100m hurdles world record en route to Nigeria’s first World Athletics gold','Proud alumna from Ijebu Ode, Ogun State'],
  ['D’Tigress — AfroBasket Dynasty','Nigerian Sports','2017–2023 Four-Peat','African Women’s Basketball','Nigerian women’s basketball team won four consecutive FIBA Women’s AfroBasket titles','Reached the Paris 2024 Olympic quarter-finals—first African basketball team ever to do so'],
  ['D’Tigers — 2015 AfroBasket Champions','Nigerian Sports','August 2015','Radès, Tunisia','Won Nigeria’s maiden FIBA Men’s AfroBasket crown and beat Team USA in a 2021 exhibition','Produced NBA champions Hakeem Olajuwon and numerous NBA draftees'],
  ['Hakeem "The Dream" Olajuwon','Nigerian Sports Icon','1994 & 1995 NBA Champion','Born in Lagos','Basketball Hall of Famer who won NBA MVP, Defensive Player of the Year, and two Finals MVPs','Famous for perfecting the unstoppable "Dream Shake" post footwork'],
  ['Dick Tiger & Hogan "Kid" Bassey','Nigerian Boxing Icons','1957–1968','World Boxing Champions','Hogan Bassey became Nigeria’s first world boxing champion (featherweight, 1957); Dick Tiger won two divisions','Pioneered Nigeria’s storied international boxing pedigree'],
  ['Quadri Aruna','Nigerian Sports Icon','Rio 2016 Quarter-finalist','Born in Oyo State','First African table tennis player to break into the ITTF World Top 10 rankings','Named ITTF Star Player of the Year in 2014'],
  ['Asisat Oshoala','Nigerian Football Icon','6× CAF Women’s POTY','Born in Ikorodu, Lagos','First African woman nominated for the Ballon d’Or Féminin and multi-time UEFA Champions League winner','Nicknamed "Agba Baller" for her clinical scoring record'],
  ['Victor Osimhen — 2023 African Footballer','Nigerian Football Icon','2022–23 Serie A Capocannoniere','Born in Ojota, Lagos','Led Napoli to their first Scudetto in 33 years and won the 2023 CAF Men’s Player of the Year','First Nigerian winner of the CAF award since Nwankwo Kanu in 1999'],
  ['Ademola Lookman — 2024 African Footballer','Nigerian Football Icon','May 2024 Hat-trick','Atalanta & Super Eagles','Scored a historic hat-trick in the 2024 UEFA Europa League final and won 2024 CAF Player of the Year','Capped a dazzling year reaching the AFCON 2023 final with Nigeria'],
  ['Samuel Okwaraji Memorial','Nigerian Football History','12 August 1989','National Stadium, Surulere','Lawyer and Super Eagles midfielder who collapsed and died on the pitch representing Nigeria vs Angola','Remembered eternally as a symbol of patriotic sacrifice'],
  ['Golden Eaglets — Record U-17 World Champions','Nigerian Football','5 FIFA U-17 Titles','1985, 1993, 2007, 2013, 2015','Nigeria holds the all-time global record of five FIFA U-17 World Cup trophies','Produced stars including Kanu, Kelechi Iheanacho, and Victor Osimhen'],
  ['FESTAC ’77 (Second World Black Arts Festival)','Nigerian Cultural Milestone','Jan–Feb 1977','Lagos (National Theatre & Festac Town)','Brought 16,000 artists from 56 nations to Lagos celebrating African music, theatre, and scholarship','Used the 16th-century Benin Queen Idia Ivory Mask as its iconic emblem'],
  ['Queen Idia Ivory Mask','Nigerian Art Treasure','16th century CE','Benin Kingdom','Exquisite carved hip pendant representing Queen Mother Idia of Oba Esigie','Served as the official global emblem of FESTAC ’77'],
  ['Ben Enwonwu (Tutu Painting)','Nigerian Art Icon','1917–1994','Onitsha & Lagos','Pioneering Nigerian modernist painter and sculptor whose portrait "Tutu" is called the African Mona Lisa','Sculpted the bronze statue of Queen Elizabeth II and "Anyanwu" at the UN HQ'],
  ['Bruce Onobrakpeya','Nigerian Art Icon','Born 1932','Agbarha-Otor, Delta State','Master printmaker of the Zaria Art Society who invented plastograph deep-etching','Awarded UNESCO Living Human Treasure honours'],
  ['Demas Nwoko','Nigerian Architecture Icon','Born 1935','Idumuje-Ugboko, Delta State','Pioneered climate-responsive Afro-modernist architecture using natural laterite earth blocks','Won the 2023 Venice Architecture Biennale Golden Lion for Lifetime Achievement'],
  ['Fela Anikulapo Kuti (Civic Impact)','Nigerian Cultural Icon','1938–1997','Kalakuta Republic & The Shrine','Created Afrobeat and used fearless musical satire to challenge military corruption and neo-colonialism','Honoured annually with the week-long Felabration festival in Lagos'],
  ['Highlife Pioneers — Rex Lawson & Victor Olaiya','Nigerian Music History','1950s–1970s','Port Harcourt & Lagos','Blended brass bands, Igbo/Yoruba melodies, and Ghanaian grooves into classic Nigerian Highlife','Victor Olaiya played at Nigeria’s 1960 Independence state ball'],
  ['King Sunny Adé (Jùjú Music)','Nigerian Music Icon','Born 1946','Ondo & Lagos','Introduced pedal-steel guitar and synthesisers to Yoruba Jùjú music, signing with Island Records','First African artist nominated twice for Grammy Awards in the 1980s–90s'],
  ['Chief Ebenezer Obey','Nigerian Music Icon','Born 1942','Abeokuta & Lagos','Master of "Miliki" Jùjú music famed for philosophical Yoruba proverbs and rich talking drums','Authored timeless classics like "Ketekete" and "Board Members"'],
  ['Osita Osadebe','Nigerian Music Icon','1936–2007','Atani, Anambra State','King of Igbo Highlife whose 1984 anthem "Osondi Owendi" became one of Nigeria’s best-selling records','Recorded over 500 songs across a 40-year career'],
  ['Oliver De Coque','Nigerian Music Icon','1947–2008','Ezinifite, Anambra State','Pioneered "Ogene Sound Super of Africa" blending Congolese guitar riffs with Igbo highlife','Released over 90 albums celebrating community achievement'],
  ['Onyeka Onwenu','Nigerian Music & Civic Icon','1952–2024','Arondizuogu & Lagos','Journalist, actress, and "Elegant Stallion" singer behind "One Love" and "Iyogogo"','Directed the BBC/NTA documentary "Nigeria: A Squandering of Riches"'],
  ['Christy Essien-Igbokwe','Nigerian Music Icon','1960–2011','Akwa Ibom & Lagos','Nigeria’s "Lady of Songs" who sang fluently in Igbo, Ibibio, Efik, Hausa, Yoruba, and English','First female president of the Performing Musicians Association of Nigeria (PMAN)'],
  ['Dan Maraya Jos','Nigerian Music Icon','1946–2015','Bukuru, Plateau State','Renowned Hausa griot and kuntigi lute virtuoso singing moral and social commentary','Honoured with national awards MON and OFR for cultural storytelling'],
  ['Mamman Shata','Nigerian Music Icon','1923–1999','Musawa, Katsina State','Legendary Hausa kalangu talking-drum singer whose oral poetry chronicled Northern history','Performed across West Africa for over five decades'],
  ['Bongos Ikwue','Nigerian Music Icon','Born 1942','Otukpo, Benue State','Idoma soul and folk-highlife maestro famed for "Still Searching" and "Cock Crow at Dawn"','Bridged Nigerian folk melodies with Western soul arrangements'],
  ['Majek Fashek','Nigerian Music Icon','1963–2020','Benin City','Reggae "Rainmaker" whose 1988 anthem "Send Down the Rain" swept Nigeria and toured globally','Blended Jamaican roots reggae with Edo percussion and talking drums'],
  ['Nigerian Television Authority (NTA)','Broadcast History','WNTV 1959 / NTA 1977','Ibadan & Abuja','Descended from WNTV Ibadan, the very first television station in Sub-Saharan Africa','Grew into Africa’s largest terrestrial television network'],
  ['The Guardian & Punch Newspapers','Nigerian Press','1971 (Punch) & 1983 (Guardian)','Lagos','Cornerstones of independent Nigerian investigative journalism and civic debate','Defended press freedom throughout military and democratic eras'],
  ['Daily Times of Nigeria','Nigerian Press History','Founded 1926','Kakawa Street, Lagos','Historic national daily led during its golden era by legendary editor Alhaji Babatunde Jose','Trained generations of Nigeria’s foremost journalists'],
  ['Babatunde Jose & Dele Giwa','Nigerian Journalism','1925–2008 / 1947–1986','Lagos','Alhaji Jose mentored modern Nigerian journalism; Dele Giwa co-founded investigative magazine Newswatch','Symbols of bold African press professionalism'],
  ['Aba & Kano Leathercraft','Artisanal Economy','Centuries-old guilds','Abia & Kano States','Kano’s red "Morocco leather" (Sokoto Red goat skin) was prized across Europe since medieval times','Modern Nigerian leatherworks power domestic and export fashion'],
  ['Bida Brass & Glass Guilds','Artisanal Economy','Nupe Kingdom heritage','Bida, Niger State','Traditional Nupe blacksmiths melt recycled glass in clay furnaces into vibrant Masaga beads','Preserves multi-generational guild apprenticeship in Niger State'],
  ['Awka Blacksmiths (Uzu Awka)','Artisanal Heritage','Centuries-old metallurgy','Awka, Anambra State','Renowned ironworkers who crafted farm tools, ceremonial staffs (oji), and ornate metal gates','Traveled across Igboland and the Niger Delta practising specialised ironworking'],
  ['Igun Street Guild, Benin City','UNESCO Intangible Link','Benin City, Edo State','Oba’s Royal Guild','Historic street where hereditary Edo casters still practise lost-wax brass and bronze sculpture','Continuously active for over six centuries'],
  ['Akwete Handwoven Cloth','Traditional Craft','Ndoki, Abia State','Women Weavers’ Guild','Intricate geometric cotton and silk textiles woven exclusively by Akwete women on broad vertical looms','Protected as an iconic emblem of southeastern Nigerian craft'],
  ['Tiv Anger Cloth','Traditional Attire','Benue State','Tiv Cultural Identity','Distinctive black-and-white striped handwoven cotton cloth symbolising peace and zebra grace','Worn proudly at Tiv weddings, funerals, and cultural festivals'],
  ['Owo Terracotta & Ivory Heritage','Archaeological Heritage','15th century CE','Ondo State','Bridged the artistic traditions of Ile-Ife naturalism and Benin court iconography','Highlights historic cultural exchanges across southern Nigeria'],
  ['Esie Soapstone Figures','Archaeological Heritage','c. 11th–15th century CE','Kwara State','Over 800 seated carved steatite human figures housed in Nigeria’s oldest museum (opened 1945)','Largest collection of ancient soapstone carvings in Sub-Saharan Africa'],
  ['Kano Kofar Mata Dye Pits','Cultural Heritage','Founded 1498','Kano City','Africa’s oldest continuously operating traditional indigo dye pits using natural baba plant dye','Operated by hereditary dyeing families for more than 500 years'],
  ['Badagry Slave Route & First Storey Building','Historical Site','1845 (building)','Badagry, Lagos State','Houses Nigeria’s first storey building (1845 CMS mission house) and Point of No Return memorial','Key West African heritage site for transatlantic history education'],
  ['Marina & Tinubu Square, Lagos','Historical Site','1861–present','Lagos Island','Tinubu Square honours Madam Efunroye Tinubu, powerful 19th-century Egba-Lagos merchant','Site of Nigeria’s iconic 1960 Independence fountain'],
  ['Tafawa Balewa Square (TBS)','Historical Site','Remodelled 1972','Lagos Island','Former Lagos Race Course where the Union Jack was lowered and Nigeria’s green-white-green hoisted on 1 Oct 1960','Adorned by four towering white horse statues and red eagle entrance'],
  ['Lagos Book & Art Festival (LABAF)','Cultural Event','Founded 1999','Freedom Park, Lagos','Africa’s biggest annual book picnic celebrating literature, theatre, and visual art','Held at Freedom Park, a former colonial prison transformed into a cultural centre'],
  ['Aké Arts and Book Festival','Cultural Event','Founded 2013','Lola Shoneyin (Abeokuta/Lagos)','Premier annual Pan-African festival bringing together novelists, poets, filmmakers, and thinkers','Showcases contemporary African literary excellence to global audiences'],
  ['Lagos Fashion Week','Creative Economy','Founded 2011','Omoyemi Akerele','Flagship continental runway spotlighting Nigerian designers like Lisa Folawiyo, Maki Oh, and Orange Culture','Drives African textile sustainability and global fashion exports'],
  ['Kannywood Cinema Hub','Northern Film Industry','Emerged 1990s','Kano State','Vibrant Hausa-language film industry producing cultural dramas and musical cinema across Northern Nigeria','Reaches tens of millions of Hausa viewers across West Africa'],
  ['Nigerian Diaspora Remittances','Macroeconomic Fact','~$20B+ annually','World Bank Data','Nigeria receives Sub-Saharan Africa’s largest annual inflow of diaspora remittances','Major driver of household investment, real estate, and startup angel funding'],
  ['Nigeria’s Cassava Global Leadership','Agriculture Fact','~60M+ tonnes/year','FAO Global Ranking','Nigeria is the world’s single largest producer of cassava, supplying garri, fufu, and industrial starch','Also ranks among the world’s top yam, sorghum, and sesame producers'],
  ['Nigerian Cocoa Belt','Agriculture Fact','Ondo, Osun, Cross River','South West & South South','Nigeria ranks among the world’s top five cocoa-producing nations','Historically financed universities, highways, and regional development'],
  ['Kano & Sokoto Onion & Tomato Belts','Agriculture Fact','Northern Irrigation','Kaduna, Kano, Sokoto, Kebbi','Supplies the vast majority of fresh tomatoes, peppers, and onions consumed nationwide','Anchored by dry-season fadama irrigation schemes'],
  ['Jos Highland Produce','Agriculture Fact','Plateau Temperate Zone','Jos Plateau','Cool mountain climate enables commercial cultivation of Irish potatoes, strawberries, and carrots','Unique horticultural niche within tropical West Africa'],
  ['Mambilla Highland Tea & Coffee','Agriculture Fact','1,500+ m elevation','Taraba State','Kakara Tea Estate on the Mambilla Plateau produces Nigeria’s signature highland black tea','Cool misty pastures also support extensive cattle ranching'],
  ['Nigerian Solid Minerals Belt','Natural Resources','44+ identified minerals','Nasarawa, Kogi, Zamfara, Enugu','Includes limestone (powering giant cement plants), bitumen, iron ore (Itakpe), coal, tin, and lithium','Key diversification pillar beyond crude oil'],
  ['Ajaokuta & Itakpe Iron Ore','Industrial History','Kogi State','North Central Nigeria','Itakpe iron ore mines feed modern railway lines toward Warri port and steel infrastructure','Built to anchor Nigeria’s heavy metallurgical ambition'],
  ['Obajana & Ibese Cement Plants','Industrial Economy','Kogi & Ogun States','Dangote Cement','Turned Nigeria from a heavy cement importer into a net regional exporter of building materials','Among the largest cement manufacturing lines in Sub-Saharan Africa'],
  ['Innoson Vehicle Manufacturing (IVM)','Industrial Economy','Founded 2007','Nnewi, Anambra State','Nigeria’s pioneering indigenous automobile manufacturer assembling SUVs, buses, and CNG vehicles','Built by industrialist Innocent Chukwuma in Nigeria’s "Japan of Africa"'],
  ['Nigeria’s National Park System','Conservation','7+ National Parks','National Park Service','Protects savannah, rainforest, montane, and wetland habitats from Cross River to Chad Basin','Safeguards endangered gorillas, elephants, lions, and migratory birds'],
  ['Lekki Conservation Centre (LCC)','Urban Nature','Established 1990','Lekki Peninsula, Lagos','78-hectare urban wetland reserve managed by the Nigerian Conservation Foundation (NCF)','Boasts Africa’s longest suspended canopy walkway at 401 metres'],
  ['Yankari vs Borgu Savannah Corridor','Ecology','Guinea & Sudan Savannah','Middle Belt & North','Transition zone between southern tropical rainforests and northern Sahelian semi-arid steppes','Gives Nigeria remarkably varied agro-ecological zones'],
  ['Harmattan Season','Nigerian Climate','November – February','Northeast Trade Winds','Cool, dry, dust-laden trade wind blowing southward from the Sahara Desert across Nigeria','Brings crisp hazy mornings and lower humidity across the dry season'],
  ['Nigeria Time Zone (WAT)','Geography & Civic','UTC+01:00','West Africa Time','Nigeria observes West Africa Time year-round with no daylight saving time shifts','Matches Lagos, Abuja, Kano, and Port Harcourt uniformly'],
  ['Nigeria International Dialling Code','Telecoms Civic','+234','ITU Allocation','Country calling code for Nigeria alongside top-level internet domain .ng','Managed locally by NiRA (.ng Registry)'],
  ['Nigeria ISO Codes','Global Standard','NG / NGA / 566','ISO 3166-1','Official two-letter (NG), three-letter (NGA), and UN M49 numeric (566) country identifiers','Used across aviation, banking SWIFT codes, and passports'],
  ['Nigerian Passport Colour','Civic Identity','Green (Standard)','Nigeria Immigration Service','Standard Nigerian ECOWAS e-passport is forest green; diplomatic is red and official is blue','Features biometric polycarbonate data pages'],
  ['National Museum, Onikan (Lagos)','Cultural Institution','Opened 1957','Lagos Island','Houses Nok terracottas, Benin bronzes, Igbo-Ukwu artefacts, and General Murtala Muhammed’s 1976 car','Flagship museum of Nigeria’s National Commission for Museums and Monuments'],
  ['Centre for Black and African Arts (CBAAC)','Cultural Institution','Established 1979','Lagos','Custodian of audio-visual archives, artworks, and colloquium papers from FESTAC ’77','Preserves Pan-African cultural memory'],
  ['Nigeria’s Global Afrobeats & Creative Export','Creative Economy','21st Century Boom','Lagos to London & US','Nigerian music, Nollywood cinema, comedy, and literature form Africa’s top soft-power export','Contributes billions of dollars to Nigeria’s services GDP'],
  ['Ooni of Ife, Sultan of Sokoto & Obi of Onitsha','Traditional Institutions','Custodians of Heritage','Osun, Sokoto & Anambra','Respected first-class traditional monarchs working alongside constitutional governors for community peace','Preserve centuries-old customary governance and festivals'],
  ['Kano Durbar & Argungu UNESCO Status','Global Recognition','Intangible Cultural Heritage','Northern Nigeria','Celebrated internationally for living equestrian, musical, and riverine heritage','Showcases Nigeria’s deep cultural continuity'],
];

export function buildNigeriaGeneralQuestions(): PublishedQuizQuestion[] {
  const questions: PublishedQuizQuestion[] = [];

  const allStates = NIGERIA_STATES_37.map((s) => s[0]);
  const allCapitals = NIGERIA_STATES_37.map((s) => s[1]);
  const allSlogans = NIGERIA_STATES_37.map((s) => s[2]);
  const allZones = ['North Central', 'North East', 'North West', 'South East', 'South South', 'South West'];
  const allYears = Array.from(new Set(NIGERIA_STATES_37.map((s) => s[4])));
  const allLgas = Array.from(new Set(NIGERIA_STATES_37.map((s) => s[5])));

  // 37 States/FCT × 8 distinct facts = 296 unique questions!
  for (let i = 0; i < NIGERIA_STATES_37.length; i++) {
    const [state, cap, slogan, zone, created, lgas, landmark, fact] = NIGERIA_STATES_37[i];
    const slug = state.toLowerCase().replace(/[^a-z0-9]+/g, '-');

    questions.push(
      createVerifiedQuestion({
        id: `ng-st-${slug}-cap`,
        canonicalFactId: `ng-state:${slug}:capital`,
        category: 'nigeria-general',
        subcategory: 'states-capitals',
        topic: `${state} Capital`,
        difficulty: 'easy',
        prompt: `What is the official administrative capital of ${state === 'Federal Capital Territory (FCT)' ? 'the Federal Capital Territory (FCT)' : `${state} State`} in Nigeria?`,
        correctAnswer: cap,
        distractorPool: allCapitals.filter((v) => v !== cap),
        explanation: `${cap} is the capital of ${state} (${zone}).`,
        sourceRef: { sourceId: 'nigeria-official-records', recordId: `ng-cap:${slug}`, referenceYear: 2024 },
      })
    );

    questions.push(
      createVerifiedQuestion({
        id: `ng-st-${slug}-slg`,
        canonicalFactId: `ng-state:${slug}:slogan`,
        category: 'nigeria-general',
        subcategory: 'states-slogans',
        topic: `${state} Slogan`,
        difficulty: 'standard',
        prompt: `Which official Nigerian state slogan belongs to ${state}?`,
        correctAnswer: slogan,
        distractorPool: allSlogans.filter((v) => v !== slogan),
        explanation: `${state} is officially nicknamed "${slogan}".`,
        sourceRef: { sourceId: 'nigeria-official-records', recordId: `ng-slg:${slug}`, referenceYear: 2024 },
      })
    );

    questions.push(
      createVerifiedQuestion({
        id: `ng-st-${slug}-slg-rev`,
        canonicalFactId: `ng-state:${slug}:slogan-reverse`,
        category: 'nigeria-general',
        subcategory: 'states-slogans',
        topic: `"${slogan}" State`,
        difficulty: 'standard',
        prompt: `Which Nigerian state carries the official nickname "${slogan}"?`,
        correctAnswer: state,
        distractorPool: allStates.filter((v) => v !== state),
        explanation: `"${slogan}" is the official slogan of ${state} (capital: ${cap}).`,
        sourceRef: { sourceId: 'nigeria-official-records', recordId: `ng-slgr:${slug}`, referenceYear: 2024 },
      })
    );

    questions.push(
      createVerifiedQuestion({
        id: `ng-st-${slug}-zone`,
        canonicalFactId: `ng-state:${slug}:geopolitical-zone`,
        category: 'nigeria-general',
        subcategory: 'geopolitical-zones',
        topic: `${state} Geopolitical Zone`,
        difficulty: 'easy',
        prompt: `To which of Nigeria’s six geopolitical zones does ${state} belong?`,
        correctAnswer: zone,
        distractorPool: allZones.filter((v) => v !== zone),
        explanation: `${state} (capital: ${cap}) is located in Nigeria’s ${zone} geopolitical zone.`,
        sourceRef: { sourceId: 'nigeria-official-records', recordId: `ng-zone:${slug}`, referenceYear: 2024 },
      })
    );

    questions.push(
      createVerifiedQuestion({
        id: `ng-st-${slug}-yr`,
        canonicalFactId: `ng-state:${slug}:creation-year`,
        category: 'nigeria-general',
        subcategory: 'state-creation',
        topic: `${state} Creation`,
        difficulty: 'challenge',
        prompt: `In which year was ${state} created in Nigeria’s federal state-creation history?`,
        correctAnswer: created,
        distractorPool: allYears.filter((v) => v !== created),
        explanation: `${state} was created in ${created}.`,
        sourceRef: { sourceId: 'nigeria-official-records', recordId: `ng-yr:${slug}`, referenceYear: 2024 },
      })
    );

    questions.push(
      createVerifiedQuestion({
        id: `ng-st-${slug}-lga`,
        canonicalFactId: `ng-state:${slug}:lga-count`,
        category: 'nigeria-general',
        subcategory: 'civic-structure',
        topic: `${state} LGAs`,
        difficulty: 'challenge',
        prompt: `How many constitutionally recognised Local Government Areas (or Area Councils) make up ${state}?`,
        correctAnswer: lgas,
        distractorPool: allLgas.filter((v) => v !== lgas),
        explanation: `${state} comprises ${lgas} under the Nigerian Constitution.`,
        sourceRef: { sourceId: 'nigeria-official-records', recordId: `ng-lga:${slug}`, referenceYear: 2024 },
      })
    );

    questions.push(
      createVerifiedQuestion({
        id: `ng-st-${slug}-lmk`,
        canonicalFactId: `ng-state:${slug}:landmark`,
        category: 'nigeria-general',
        subcategory: 'landmarks-geography',
        topic: `${state} Landmark`,
        difficulty: 'standard',
        prompt: `In which Nigerian state would you find ${landmark}?`,
        correctAnswer: state,
        distractorPool: allStates.filter((v) => v !== state),
        explanation: `${landmark} is a signature destination in ${state} (${zone}).`,
        sourceRef: { sourceId: 'nigeria-official-records', recordId: `ng-lmk:${slug}`, referenceYear: 2024 },
      })
    );

    questions.push(
      createVerifiedQuestion({
        id: `ng-st-${slug}-fct`,
        canonicalFactId: `ng-state:${slug}:profile-fact`,
        category: 'nigeria-general',
        subcategory: 'heritage-economy',
        topic: `${state} Profile`,
        difficulty: 'standard',
        prompt: `Which Nigerian state matches this verified profile: "${fact}"?`,
        correctAnswer: state,
        distractorPool: allStates.filter((v) => v !== state),
        explanation: `${state} ("${slogan}", capital: ${cap}): ${fact}.`,
        sourceRef: { sourceId: 'nigeria-official-records', recordId: `ng-fct:${slug}`, referenceYear: 2024 },
      })
    );
  }

  // 225 Additional Nigerian Facts × 6 distinct dimensions = 1,350 unique questions! (Total = 1,646!)
  const allFactNames = NIGERIA_FACTS.map((f) => f[0]);
  const allFactDomains = Array.from(new Set(NIGERIA_FACTS.map((f) => f[1])));
  const allFactDates = Array.from(new Set(NIGERIA_FACTS.map((f) => f[2])));
  const allFactLocations = Array.from(new Set(NIGERIA_FACTS.map((f) => f[3])));

  for (let i = 0; i < NIGERIA_FACTS.length; i++) {
    const [entity, domain, dateOrMetric, loc, fact, sig] = NIGERIA_FACTS[i];
    const diff = i % 3 === 0 ? 'easy' : i % 3 === 1 ? 'standard' : 'challenge';

    questions.push(
      createVerifiedQuestion({
        id: `ng-f-${i + 1}-dt`,
        canonicalFactId: `ng-fact:${i + 1}:date-metric`,
        category: 'nigeria-general',
        subcategory: 'civic-history',
        topic: `${entity} Milestone`,
        difficulty: diff === 'easy' ? 'standard' : 'challenge',
        prompt: `Which verified date, era, or metric is associated with "${entity}" in Nigeria?`,
        correctAnswer: dateOrMetric,
        distractorPool: allFactDates.filter((v) => v !== dateOrMetric),
        explanation: `${entity} (${loc}) is associated with ${dateOrMetric}. ${fact}.`,
        sourceRef: { sourceId: 'nigeria-official-records', recordId: `ng-fdt:${i + 1}`, referenceYear: 2024 },
      })
    );

    questions.push(
      createVerifiedQuestion({
        id: `ng-f-${i + 1}-loc`,
        canonicalFactId: `ng-fact:${i + 1}:location-affiliation`,
        category: 'nigeria-general',
        subcategory: 'civic-history',
        topic: `${entity} Location`,
        difficulty: diff,
        prompt: `Which location, title, or affiliation is directly linked with "${entity}"?`,
        correctAnswer: loc,
        distractorPool: allFactLocations.filter((v) => v !== loc),
        explanation: `${entity} is closely linked with ${loc}.`,
        sourceRef: { sourceId: 'nigeria-official-records', recordId: `ng-floc:${i + 1}`, referenceYear: 2024 },
      })
    );

    questions.push(
      createVerifiedQuestion({
        id: `ng-f-${i + 1}-dom`,
        canonicalFactId: `ng-fact:${i + 1}:domain`,
        category: 'nigeria-general',
        subcategory: 'civic-history',
        topic: `${entity} Domain`,
        difficulty: 'easy',
        prompt: `Under which area of Nigerian national life does "${entity}" primarily fall?`,
        correctAnswer: domain,
        distractorPool: allFactDomains.filter((v) => v !== domain),
        explanation: `${entity} belongs to ${domain}.`,
        sourceRef: { sourceId: 'nigeria-official-records', recordId: `ng-fdom:${i + 1}`, referenceYear: 2024 },
      })
    );

    questions.push(
      createVerifiedQuestion({
        id: `ng-f-${i + 1}-fct`,
        canonicalFactId: `ng-fact:${i + 1}:verified-fact`,
        category: 'nigeria-general',
        subcategory: 'heritage-economy',
        topic: `${entity} Fact`,
        difficulty: diff,
        prompt: `Which Nigerian landmark, institution, or pioneer matches this fact: "${fact}"?`,
        correctAnswer: entity,
        distractorPool: allFactNames.filter((v) => v !== entity),
        explanation: `${entity} (${dateOrMetric}): ${fact}.`,
        sourceRef: { sourceId: 'nigeria-official-records', recordId: `ng-ffct:${i + 1}`, referenceYear: 2024 },
      })
    );

    questions.push(
      createVerifiedQuestion({
        id: `ng-f-${i + 1}-sig`,
        canonicalFactId: `ng-fact:${i + 1}:significance`,
        category: 'nigeria-general',
        subcategory: 'heritage-economy',
        topic: `${entity} Legacy`,
        difficulty: 'standard',
        prompt: `Which Nigerian subject is renowned for this significance: "${sig}"?`,
        correctAnswer: entity,
        distractorPool: allFactNames.filter((v) => v !== entity),
        explanation: `${entity}: ${sig}.`,
        sourceRef: { sourceId: 'nigeria-official-records', recordId: `ng-fsig:${i + 1}`, referenceYear: 2024 },
      })
    );

    questions.push(
      createVerifiedQuestion({
        id: `ng-f-${i + 1}-ctx`,
        canonicalFactId: `ng-fact:${i + 1}:context-lookup`,
        category: 'nigeria-general',
        subcategory: 'civic-history',
        topic: `${entity} Context`,
        difficulty: 'standard',
        prompt: `Associated with ${loc} (${dateOrMetric}), which Nigerian subject fits: "${sig}"?`,
        correctAnswer: entity,
        distractorPool: allFactNames.filter((v) => v !== entity),
        explanation: `${entity} (${loc}, ${dateOrMetric}): ${sig}.`,
        sourceRef: { sourceId: 'nigeria-official-records', recordId: `ng-fctx:${i + 1}`, referenceYear: 2024 },
      })
    );
  }

  return questions;
}
