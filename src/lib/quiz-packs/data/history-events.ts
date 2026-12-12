export interface HistoryEventFact {
  year: number;
  label: string;
  region:
    | "Nigeria"
    | "Africa"
    | "Europe"
    | "Asia"
    | "Americas"
    | "Global";
  figure: string;
  summary: string;
}

export const HISTORY_EVENTS: readonly HistoryEventFact[] = [
  // Nigeria & Africa
  { year: 1914, label: "Amalgamation of the Northern and Southern Protectorates of Nigeria", region: "Nigeria", figure: "Lord Frederick Lugard", summary: "Merged the Northern and Southern Protectorates into the Colony and Protectorate of Nigeria." },
  { year: 1960, label: "Nigerian Independence from British colonial rule", region: "Nigeria", figure: "Sir Abubakar Tafawa Balewa", summary: "Nigeria became a sovereign nation on 1 October 1960." },
  { year: 1963, label: "Nigeria becomes a Federal Republic", region: "Nigeria", figure: "Dr. Nnamdi Azikiwe", summary: "Nigeria adopted a Republican Constitution on 1 October 1963 with Nnamdi Azikiwe as first President." },
  { year: 1991, label: "Abuja officially replaces Lagos as Nigeria's Federal Capital", region: "Nigeria", figure: "General Ibrahim Babangida", summary: "The Federal Capital officially relocated to Abuja on 12 December 1991." },
  { year: 1999, label: "Nigeria returns to democratic civilian rule (Fourth Republic)", region: "Nigeria", figure: "Olusegun Obasanjo", summary: "Marked the inauguration of Nigeria's Fourth Republic on 29 May 1999." },
  { year: 1973, label: "Establishment of the National Youth Service Corps (NYSC) in Nigeria", region: "Nigeria", figure: "General Yakubu Gowon", summary: "Created to foster national unity and post-war reconstruction across Nigeria." },
  { year: 1958, label: "Establishment of the Central Bank of Nigeria (CBN) by Act", region: "Nigeria", figure: "Roy Pentelow Fenton", summary: "The CBN Act of 1958 founded Nigeria's apex monetary authority, commencing operations in 1959." },
  { year: 1956, label: "First commercial crude oil discovery in Nigeria at Oloibiri", region: "Nigeria", figure: "Shell-BP Exploration", summary: "Commercial oil was struck at Oloibiri in present-day Bayelsa State." },
  { year: 1948, label: "Founding of University College Ibadan, Nigeria's first university", region: "Nigeria", figure: "Kenneth Mellanby", summary: "Opened in 1948 as an external college of the University of London." },
  { year: 1977, label: "FESTAC '77 Second World Black and African Festival of Arts and Culture in Lagos", region: "Nigeria", figure: "Wole Soyinka & African delegates", summary: "Brought together artists and scholars from 56 African and diaspora nations in Lagos." },
  { year: 1929, label: "Aba Women's War (Ogu Umunwanyi) against colonial taxation in southeastern Nigeria", region: "Nigeria", figure: "Nwanyeruwa & Igbo/Ibibio women", summary: "Landmark women-led anticolonial protest that reformed the warrant chief system." },
  { year: 1897, label: "British punitive expedition against the Kingdom of Benin", region: "Nigeria", figure: "Oba Ovonramwen Nogbaisi", summary: "Led to the looting of thousands of Benin Bronzes now central to restitution efforts." },
  { year: 1804, label: "Founding of the Sokoto Caliphate in northern Nigeria", region: "Nigeria", figure: "Usman dan Fodio", summary: "Established one of West Africa's largest and most scholarly 19th-century states." },
  { year: 1324, label: "Mansa Musa's famous pilgrimage from the Mali Empire to Mecca", region: "Africa", figure: "Mansa Musa", summary: "Showcased West Africa's immense gold wealth and made Timbuktu renowned worldwide." },
  { year: 1957, label: "Ghana becomes the first Sub-Saharan African nation to gain independence from colonial rule", region: "Africa", figure: "Kwame Nkrumah", summary: "The Gold Coast became independent Ghana on 6 March 1957." },
  { year: 1963, label: "Founding of the Organisation of African Unity (OAU) in Addis Ababa", region: "Africa", figure: "Haile Selassie & 32 African heads of state", summary: "Precursor to today's African Union (AU), advancing continental unity and decolonization." },
  { year: 1975, label: "Signing of the Treaty of Lagos creating ECOWAS", region: "Africa", figure: "Yakubu Gowon & Gnassingbe Eyadema", summary: "Founded the Economic Community of West African States on 28 May 1975." },
  { year: 1990, label: "Release of Nelson Mandela from Victor Verster Prison in South Africa", region: "Africa", figure: "Nelson Mandela", summary: "Ended 27 years of imprisonment on 11 February 1990, paving the way to democracy." },
  { year: 1994, label: "South Africa's first multiracial democratic elections", region: "Africa", figure: "Nelson Mandela", summary: "Ended apartheid and elected Nelson Mandela as South Africa's first Black President." },
  { year: 2002, label: "Launch of the African Union (AU) replacing the OAU in Durban", region: "Africa", figure: "Thabo Mbeki", summary: "Formally inaugurated the African Union on 9 July 2002." },
  { year: 1896, label: "Battle of Adwa defending Ethiopian sovereignty against Italy", region: "Africa", figure: "Emperor Menelik II & Empress Taytu", summary: "Decisive Ethiopian victory preserving independence during the Scramble for Africa." },
  { year: 1884, label: "Opening of the Berlin Conference partitioning Africa among European powers", region: "Africa", figure: "Otto von Bismarck", summary: "Formalized colonial claims across Africa without African representation." },
  { year: 1962, label: "Algerian independence following the Evian Accords", region: "Africa", figure: "Ahmed Ben Bella", summary: "Ended 132 years of French colonial rule in Algeria." },
  { year: 1964, label: "Union of Tanganyika and Zanzibar forming Tanzania", region: "Africa", figure: "Julius Nyerere", summary: "Created the United Republic of Tanzania on 26 April 1964." },
  { year: 1869, label: "Opening of the Suez Canal in Egypt", region: "Africa", figure: "Ferdinand de Lesseps", summary: "Connected the Mediterranean Sea directly to the Red Sea, transforming maritime trade." },
  // Global & World History
  { year: 1215, label: "Sealing of the Magna Carta at Runnymede in England", region: "Europe", figure: "King John of England", summary: "Established the foundational principle that even the monarch is subject to law." },
  { year: 1440, label: "Invention of the movable-type printing press in Mainz", region: "Europe", figure: "Johannes Gutenberg", summary: "Revolutionized literacy, science, and the spread of knowledge worldwide." },
  { year: 1492, label: "Christopher Columbus's transatlantic voyage reaching the Caribbean", region: "Americas", figure: "Christopher Columbus", summary: "Initiated sustained contact and the Columbian Exchange between hemispheres." },
  { year: 1687, label: "Publication of Isaac Newton's Principia Mathematica", region: "Europe", figure: "Sir Isaac Newton", summary: "Formulated the laws of motion and universal gravitation." },
  { year: 1776, label: "Adoption of the United States Declaration of Independence", region: "Americas", figure: "Thomas Jefferson", summary: "Proclaimed the thirteen American colonies independent on 4 July 1776." },
  { year: 1789, label: "Storming of the Bastille sparking the French Revolution", region: "Europe", figure: "French revolutionaries", summary: "Marked the collapse of absolute monarchy in France on 14 July 1789." },
  { year: 1804, label: "Haiti declares independence as the first Black-led republic in the modern world", region: "Americas", figure: "Jean-Jacques Dessalines & Toussaint Louverture", summary: "Victory of the Haitian Revolution ended slavery and French colonial rule." },
  { year: 1833, label: "Slavery Abolition Act passed across most of the British Empire", region: "Europe", figure: "William Wilberforce & abolitionists", summary: "Legally abolished slavery across British colonies following decades of campaigning." },
  { year: 1859, label: "Publication of On the Origin of Species", region: "Europe", figure: "Charles Darwin", summary: "Introduced evolutionary biology driven by natural selection." },
  { year: 1865, label: "Ratification of the 13th Amendment abolishing slavery in the United States", region: "Americas", figure: "Abraham Lincoln", summary: "Permanently outlawed chattel slavery across the United States." },
  { year: 1876, label: "First patented practical telephone call", region: "Americas", figure: "Alexander Graham Bell", summary: "Demonstrated live voice transmission over electrical wire." },
  { year: 1903, label: "First powered, controlled airplane flight at Kitty Hawk", region: "Americas", figure: "Orville and Wilbur Wright", summary: "The Wright Flyer stayed aloft for 12 seconds on 17 December 1903." },
  { year: 1914, label: "Outbreak of World War I in Europe", region: "Global", figure: "European Alliance Powers", summary: "Triggered after the assassination of Archduke Franz Ferdinand in Sarajevo." },
  { year: 1918, label: "Armistice ending World War I fighting on the Western Front", region: "Global", figure: "Allied and Central Powers", summary: "Took effect at 11:00 on 11 November 1918." },
  { year: 1928, label: "Discovery of penicillin, the first widely used antibiotic", region: "Europe", figure: "Alexander Fleming", summary: "Transformed modern medicine by curing previously fatal bacterial infections." },
  { year: 1939, label: "Outbreak of World War II in Europe", region: "Global", figure: "Allied and Axis Powers", summary: "Began with the invasion of Poland on 1 September 1939." },
  { year: 1945, label: "Founding of the United Nations (UN) in San Francisco", region: "Global", figure: "51 Founding Member States", summary: "The UN Charter entered into force on 24 October 1945 to maintain international peace." },
  { year: 1947, label: "Independence of India and creation of Pakistan", region: "Asia", figure: "Mahatma Gandhi, Jawaharlal Nehru & Muhammad Ali Jinnah", summary: "Ended British Raj governance across the Indian subcontinent." },
  { year: 1948, label: "Adoption of the Universal Declaration of Human Rights by the UN", region: "Global", figure: "Eleanor Roosevelt & UN Drafting Committee", summary: "Established a common global standard of fundamental human rights." },
  { year: 1953, label: "Discovery of the double-helix structure of DNA", region: "Europe", figure: "Rosalind Franklin, James Watson & Francis Crick", summary: "Unlocked modern molecular genetics and biotechnology." },
  { year: 1957, label: "Launch of Sputnik 1, the first artificial Earth satellite", region: "Global", figure: "Sergei Korolev (USSR)", summary: "Inaugurated the Space Age on 4 October 1957." },
  { year: 1961, label: "First human spaceflight orbiting Earth aboard Vostok 1", region: "Global", figure: "Yuri Gagarin", summary: "Completed a 108-minute orbital flight on 12 April 1961." },
  { year: 1969, label: "Apollo 11 first crewed Moon landing", region: "Global", figure: "Neil Armstrong, Buzz Aldrin & Michael Collins", summary: "Neil Armstrong stepped onto the Sea of Tranquility on 20 July 1969." },
  { year: 1989, label: "Fall of the Berlin Wall in Germany", region: "Europe", figure: "East and West Berliners", summary: "Symbolized the end of the Cold War division of Europe on 9 November 1989." },
  { year: 1989, label: "Invention of the World Wide Web at CERN", region: "Global", figure: "Tim Berners-Lee", summary: "Proposed HTTP, HTML, and URLs connecting global hypertext documents." },
  { year: 1995, label: "Establishment of the World Trade Organization (WTO)", region: "Global", figure: "Marrakesh Agreement signatories", summary: "Replaced GATT as the principal global trade rules institution." },
  { year: 2003, label: "Completion of the Human Genome Project", region: "Global", figure: "International Human Genome Sequencing Consortium", summary: "Mapped the reference sequence of human DNA." },
  { year: 2015, label: "Adoption of the Paris Climate Agreement at COP21", region: "Global", figure: "196 UNFCCC Parties", summary: "Set global goals to limit long-term warming well below 2 degrees Celsius." },
  { year: 2021, label: "Launch of the James Webb Space Telescope (JWST)", region: "Global", figure: "NASA, ESA & CSA", summary: "Largest infrared space observatory launched on 25 December 2021." },
];
