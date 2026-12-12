export interface OrganFact {
  organ: string;
  system:
    | "Circulatory"
    | "Respiratory"
    | "Digestive"
    | "Nervous"
    | "Endocrine"
    | "Urinary"
    | "Immune"
    | "Musculoskeletal"
    | "Integumentary";
  primaryRole: string;
}

export interface VitaminFact {
  vitamin: string;
  chemicalName: string;
  deficiency: string;
  source: string;
}

export interface HormoneFact {
  hormone: string;
  gland: string;
  function: string;
}

export interface CodonFact {
  rna: string;
  aminoAcid: string;
  code3: string;
}

export interface PlanetFact {
  name: string;
  orderFromSun: number;
  kind: "Terrestrial" | "Gas Giant" | "Ice Giant";
  moonsLabel: string;
  gravity: number;
  highlight: string;
}

export interface SpaceMissionFact {
  mission: string;
  year: number;
  agency: string;
  achievement: string;
}

export interface SiUnitFact {
  quantity: string;
  unit: string;
  symbol: string;
  formula: string;
}

export const ORGAN_FACTS: readonly OrganFact[] = [
  { organ: "Heart", system: "Circulatory", primaryRole: "Pumps oxygenated and deoxygenated blood through four chambers" },
  { organ: "Lungs", system: "Respiratory", primaryRole: "Exchanges oxygen and carbon dioxide across alveoli" },
  { organ: "Liver", system: "Digestive", primaryRole: "Produces bile, detoxifies blood, and stores glycogen" },
  { organ: "Pancreas", system: "Endocrine", primaryRole: "Secretes insulin and glucagon plus digestive enzymes" },
  { organ: "Kidneys", system: "Urinary", primaryRole: "Filters nitrogenous waste (urea) from blood to form urine" },
  { organ: "Cerebellum", system: "Nervous", primaryRole: "Coordinates voluntary motor balance and fine movement" },
  { organ: "Hippocampus", system: "Nervous", primaryRole: "Consolidates short-term memories into long-term memory" },
  { organ: "Medulla oblongata", system: "Nervous", primaryRole: "Regulates involuntary breathing, heart rate, and blood pressure" },
  { organ: "Small intestine", system: "Digestive", primaryRole: "Absorbs most digested nutrients through microscopic villi" },
  { organ: "Large intestine (Colon)", system: "Digestive", primaryRole: "Absorbs water and electrolytes from undigested food" },
  { organ: "Stomach", system: "Digestive", primaryRole: "Churns food with hydrochloric acid and pepsin enzyme" },
  { organ: "Spleen", system: "Immune", primaryRole: "Filters aged red blood cells and stores immune lymphocytes" },
  { organ: "Thymus", system: "Immune", primaryRole: "Site where T-lymphocyte immune cells mature" },
  { organ: "Bone marrow", system: "Immune", primaryRole: "Produces red blood cells, white blood cells, and platelets" },
  { organ: "Thyroid gland", system: "Endocrine", primaryRole: "Secretes thyroxine to regulate basal metabolic rate" },
  { organ: "Pituitary gland", system: "Endocrine", primaryRole: "Master endocrine gland controlling growth and multiple target glands" },
  { organ: "Adrenal glands", system: "Endocrine", primaryRole: "Produces adrenaline (epinephrine) and cortisol during stress" },
  { organ: "Skin (Epidermis & Dermis)", system: "Integumentary", primaryRole: "Largest human organ protecting against pathogens and regulating temperature" },
  { organ: "Femur", system: "Musculoskeletal", primaryRole: "Longest and strongest bone in the human body, located in the thigh" },
  { organ: "Stapes", system: "Musculoskeletal", primaryRole: "Smallest bone in the human body, located inside the middle ear" },
  { organ: "Diaphragm", system: "Respiratory", primaryRole: "Dome-shaped muscle whose contraction draws air into the lungs" },
  { organ: "Gallbladder", system: "Digestive", primaryRole: "Stores and concentrates bile produced by the liver" },
  { organ: "Retina", system: "Nervous", primaryRole: "Light-sensitive eye layer containing rod and cone photoreceptors" },
  { organ: "Cochlea", system: "Nervous", primaryRole: "Spiral inner-ear structure converting sound vibrations into nerve impulses" },
];

export const VITAMIN_FACTS: readonly VitaminFact[] = [
  { vitamin: "Vitamin A", chemicalName: "Retinol", deficiency: "Night blindness (xerophthalmia)", source: "Carrots, palm oil, sweet potatoes, and leafy greens" },
  { vitamin: "Vitamin B1", chemicalName: "Thiamine", deficiency: "Beriberi", source: "Whole grains, beans, and legumes" },
  { vitamin: "Vitamin B3", chemicalName: "Niacin", deficiency: "Pellagra", source: "Peanuts, fish, poultry, and whole grains" },
  { vitamin: "Vitamin B9", chemicalName: "Folate (Folic Acid)", deficiency: "Megaloblastic anemia & neural tube defects", source: "Dark leafy spinach, beans, and citrus" },
  { vitamin: "Vitamin B12", chemicalName: "Cobalamin", deficiency: "Pernicious anemia & nerve damage", source: "Fish, meat, eggs, and fortified cereals" },
  { vitamin: "Vitamin C", chemicalName: "Ascorbic Acid", deficiency: "Scurvy (bleeding gums)", source: "Oranges, guava, peppers, and citrus fruits" },
  { vitamin: "Vitamin D", chemicalName: "Calciferol", deficiency: "Rickets in children / Osteomalacia in adults", source: "Sunlight exposure, oily fish, and fortified milk" },
  { vitamin: "Vitamin E", chemicalName: "Tocopherol", deficiency: "Neuromuscular weakness & oxidative cell stress", source: "Nuts, seeds, and vegetable oils" },
  { vitamin: "Vitamin K", chemicalName: "Phylloquinone", deficiency: "Impaired blood clotting (hemorrhage)", source: "Green leafy vegetables like kale and ugu" },
  { vitamin: "Iron (Mineral)", chemicalName: "Fe2+ / Heme", deficiency: "Iron-deficiency anemia", source: "Red meat, beans, spinach, and liver" },
  { vitamin: "Iodine (Mineral)", chemicalName: "Iodide", deficiency: "Goitre (enlarged thyroid)", source: "Iodized salt and seafood" },
  { vitamin: "Calcium (Mineral)", chemicalName: "Ca2+", deficiency: "Osteoporosis & brittle bones", source: "Dairy, sardines, and leafy greens" },
];

export const HORMONE_FACTS: readonly HormoneFact[] = [
  { hormone: "Insulin", gland: "Pancreas (Beta cells)", function: "Lowers blood glucose by promoting cellular uptake and glycogen storage" },
  { hormone: "Glucagon", gland: "Pancreas (Alpha cells)", function: "Raises blood glucose by triggering glycogen breakdown in the liver" },
  { hormone: "Adrenaline (Epinephrine)", gland: "Adrenal medulla", function: "Triggers the fight-or-flight response, raising heart rate and alertness" },
  { hormone: "Melatonin", gland: "Pineal gland", function: "Regulates circadian rhythm and sleep-wake cycles" },
  { hormone: "Thyroxine (T4)", gland: "Thyroid gland", function: "Controls cellular metabolism, growth, and body heat production" },
  { hormone: "Oxytocin", gland: "Posterior pituitary", function: "Stimulates uterine contractions during childbirth and social bonding" },
  { hormone: "Antidiuretic Hormone (ADH)", gland: "Posterior pituitary", function: "Increases water reabsorption in kidney collecting ducts" },
  { hormone: "Cortisol", gland: "Adrenal cortex", function: "Modulates long-term stress response, blood sugar, and inflammation" },
  { hormone: "Growth Hormone (Somatotropin)", gland: "Anterior pituitary", function: "Promotes bone and tissue growth during childhood and repair in adults" },
  { hormone: "Erythropoietin (EPO)", gland: "Kidneys", function: "Stimulates red blood cell production in bone marrow" },
];

export const CODON_FACTS: readonly CodonFact[] = [
  { rna: "AUG", aminoAcid: "Methionine (Start codon)", code3: "Met" },
  { rna: "UAA", aminoAcid: "Stop codon (Ochre)", code3: "STOP" },
  { rna: "UAG", aminoAcid: "Stop codon (Amber)", code3: "STOP" },
  { rna: "UGA", aminoAcid: "Stop codon (Opal)", code3: "STOP" },
  { rna: "UUU", aminoAcid: "Phenylalanine", code3: "Phe" },
  { rna: "UUA", aminoAcid: "Leucine", code3: "Leu" },
  { rna: "AUU", aminoAcid: "Isoleucine", code3: "Ile" },
  { rna: "GUU", aminoAcid: "Valine", code3: "Val" },
  { rna: "UCU", aminoAcid: "Serine", code3: "Ser" },
  { rna: "CCU", aminoAcid: "Proline", code3: "Pro" },
  { rna: "ACU", aminoAcid: "Threonine", code3: "Thr" },
  { rna: "GCU", aminoAcid: "Alanine", code3: "Ala" },
  { rna: "UAU", aminoAcid: "Tyrosine", code3: "Tyr" },
  { rna: "CAU", aminoAcid: "Histidine", code3: "His" },
  { rna: "CAA", aminoAcid: "Glutamine", code3: "Gln" },
  { rna: "AAU", aminoAcid: "Asparagine", code3: "Asn" },
  { rna: "AAA", aminoAcid: "Lysine", code3: "Lys" },
  { rna: "GAU", aminoAcid: "Aspartic Acid", code3: "Asp" },
  { rna: "GAA", aminoAcid: "Glutamic Acid", code3: "Glu" },
  { rna: "UGU", aminoAcid: "Cysteine", code3: "Cys" },
  { rna: "UGG", aminoAcid: "Tryptophan", code3: "Trp" },
  { rna: "CGU", aminoAcid: "Arginine", code3: "Arg" },
  { rna: "GGU", aminoAcid: "Glycine", code3: "Gly" },
];

export const PLANET_FACTS: readonly PlanetFact[] = [
  { name: "Mercury", orderFromSun: 1, kind: "Terrestrial", moonsLabel: "0 natural moons", gravity: 3.7, highlight: "Smallest and innermost planet with the shortest 88-Earth-day year" },
  { name: "Venus", orderFromSun: 2, kind: "Terrestrial", moonsLabel: "0 natural moons", gravity: 8.87, highlight: "Hottest planet due to dense CO2 greenhouse effect and rotates backwards (retrograde)" },
  { name: "Earth", orderFromSun: 3, kind: "Terrestrial", moonsLabel: "1 moon (Luna)", gravity: 9.8, highlight: "Densest planet in the Solar System and the only known world with liquid surface oceans and life" },
  { name: "Mars", orderFromSun: 4, kind: "Terrestrial", moonsLabel: "2 moons (Phobos & Deimos)", gravity: 3.72, highlight: "The Red Planet, home to Olympus Mons and Valles Marineris" },
  { name: "Jupiter", orderFromSun: 5, kind: "Gas Giant", moonsLabel: "95+ confirmed moons (incl. Ganymede & Europa)", gravity: 24.8, highlight: "Largest planet in the Solar System, famous for the Great Red Spot" },
  { name: "Saturn", orderFromSun: 6, kind: "Gas Giant", moonsLabel: "145+ confirmed moons (incl. Titan & Enceladus)", gravity: 10.4, highlight: "Iconic icy ring system and average density lower than liquid water" },
  { name: "Uranus", orderFromSun: 7, kind: "Ice Giant", moonsLabel: "28 confirmed moons (incl. Titania & Miranda)", gravity: 8.69, highlight: "Tilted ~98 degrees on its side, rolling around the Sun" },
  { name: "Neptune", orderFromSun: 8, kind: "Ice Giant", moonsLabel: "16 confirmed moons (incl. Triton)", gravity: 11.15, highlight: "Outermost major planet with the fastest supersonic winds in the Solar System" },
];

export const SPACE_MISSIONS: readonly SpaceMissionFact[] = [
  { mission: "Sputnik 1", year: 1957, agency: "Soviet Space Program", achievement: "First artificial satellite placed into Earth orbit" },
  { mission: "Vostok 1", year: 1961, agency: "Soviet Space Program", achievement: "Carried Yuri Gagarin on the first human orbital spaceflight" },
  { mission: "Apollo 11", year: 1969, agency: "NASA", achievement: "First crewed mission to land humans on the Moon" },
  { mission: "Voyager 1", year: 1977, agency: "NASA", achievement: "Farthest human-made spacecraft, first to enter interstellar space" },
  { mission: "Hubble Space Telescope", year: 1990, agency: "NASA / ESA", achievement: "Space-based optical observatory that measured cosmic expansion" },
  { mission: "International Space Station (Zarya)", year: 1998, agency: "International Partnership", achievement: "Modular orbital laboratory continuously inhabited since November 2000" },
  { mission: "NigeriaSat-1", year: 2003, agency: "NASRDA (Nigeria)", achievement: "Nigeria's first Earth-observation satellite launched in the Disaster Monitoring Constellation" },
  { mission: "Cassini-Huygens", year: 2005, agency: "NASA / ESA / ASI", achievement: "Landed the Huygens probe on Saturn's largest moon, Titan" },
  { mission: "New Horizons", year: 2015, agency: "NASA", achievement: "First spacecraft to perform a close flyby of Pluto" },
  { mission: "Perseverance & Ingenuity", year: 2021, agency: "NASA", achievement: "Achieved the first powered, controlled helicopter flight on Mars" },
  { mission: "James Webb Space Telescope", year: 2021, agency: "NASA / ESA / CSA", achievement: "Deep-space infrared observatory at the Sun-Earth L2 point" },
  { mission: "Chandrayaan-3", year: 2023, agency: "ISRO (India)", achievement: "First mission to achieve a soft landing near the Moon's south polar region" },
];

export const SI_UNITS: readonly SiUnitFact[] = [
  { quantity: "Force", unit: "Newton", symbol: "N", formula: "kg·m/s²" },
  { quantity: "Energy / Work", unit: "Joule", symbol: "J", formula: "N·m" },
  { quantity: "Power", unit: "Watt", symbol: "W", formula: "J/s" },
  { quantity: "Pressure", unit: "Pascal", symbol: "Pa", formula: "N/m²" },
  { quantity: "Frequency", unit: "Hertz", symbol: "Hz", formula: "1/s" },
  { quantity: "Electric Charge", unit: "Coulomb", symbol: "C", formula: "A·s" },
  { quantity: "Electric Potential (Voltage)", unit: "Volt", symbol: "V", formula: "J/C" },
  { quantity: "Electrical Resistance", unit: "Ohm", symbol: "Ω", formula: "V/A" },
  { quantity: "Electric Current", unit: "Ampere", symbol: "A", formula: "C/s" },
  { quantity: "Capacitance", unit: "Farad", symbol: "F", formula: "C/V" },
  { quantity: "Magnetic Flux Density", unit: "Tesla", symbol: "T", formula: "Wb/m²" },
  { quantity: "Magnetic Flux", unit: "Weber", symbol: "Wb", formula: "V·s" },
  { quantity: "Inductance", unit: "Henry", symbol: "H", formula: "Wb/A" },
  { quantity: "Luminous Flux", unit: "Lumen", symbol: "lm", formula: "cd·sr" },
  { quantity: "Illuminance", unit: "Lux", symbol: "lx", formula: "lm/m²" },
  { quantity: "Radioactive Activity", unit: "Becquerel", symbol: "Bq", formula: "1 decay/s" },
  { quantity: "Thermodynamic Temperature", unit: "Kelvin", symbol: "K", formula: "°C + 273.15" },
  { quantity: "Amount of Substance", unit: "Mole", symbol: "mol", formula: "6.022 × 10²³ particles" },
];
