export interface ElementFact {
  number: number;
  symbol: string;
  name: string;
  mass: number;
  group: number;
  period: number;
  category:
    | "Nonmetal"
    | "Noble Gas"
    | "Alkali Metal"
    | "Alkaline Earth Metal"
    | "Metalloid"
    | "Halogen"
    | "Transition Metal"
    | "Post-Transition Metal"
    | "Lanthanide"
    | "Actinide";
  state: "Gas" | "Liquid" | "Solid";
}

export interface CompoundFact {
  formula: string;
  name: string;
  molarMass: number;
  kind: string;
  use: string;
}

type ElemTuple = [
  number,
  string,
  string,
  number,
  number,
  number,
  ElementFact["category"],
  ElementFact["state"],
];

const RAW_ELEMENTS: readonly ElemTuple[] = [
  [1, "H", "Hydrogen", 1, 1, 1, "Nonmetal", "Gas"],
  [2, "He", "Helium", 4, 18, 1, "Noble Gas", "Gas"],
  [3, "Li", "Lithium", 7, 1, 2, "Alkali Metal", "Solid"],
  [4, "Be", "Beryllium", 9, 2, 2, "Alkaline Earth Metal", "Solid"],
  [5, "B", "Boron", 11, 13, 2, "Metalloid", "Solid"],
  [6, "C", "Carbon", 12, 14, 2, "Nonmetal", "Solid"],
  [7, "N", "Nitrogen", 14, 15, 2, "Nonmetal", "Gas"],
  [8, "O", "Oxygen", 16, 16, 2, "Nonmetal", "Gas"],
  [9, "F", "Fluorine", 19, 17, 2, "Halogen", "Gas"],
  [10, "Ne", "Neon", 20, 18, 2, "Noble Gas", "Gas"],
  [11, "Na", "Sodium", 23, 1, 3, "Alkali Metal", "Solid"],
  [12, "Mg", "Magnesium", 24, 2, 3, "Alkaline Earth Metal", "Solid"],
  [13, "Al", "Aluminium", 27, 13, 3, "Post-Transition Metal", "Solid"],
  [14, "Si", "Silicon", 28, 14, 3, "Metalloid", "Solid"],
  [15, "P", "Phosphorus", 31, 15, 3, "Nonmetal", "Solid"],
  [16, "S", "Sulfur", 32, 16, 3, "Nonmetal", "Solid"],
  [17, "Cl", "Chlorine", 35.5, 17, 3, "Halogen", "Gas"],
  [18, "Ar", "Argon", 40, 18, 3, "Noble Gas", "Gas"],
  [19, "K", "Potassium", 39, 1, 4, "Alkali Metal", "Solid"],
  [20, "Ca", "Calcium", 40, 2, 4, "Alkaline Earth Metal", "Solid"],
  [21, "Sc", "Scandium", 45, 3, 4, "Transition Metal", "Solid"],
  [22, "Ti", "Titanium", 48, 4, 4, "Transition Metal", "Solid"],
  [23, "V", "Vanadium", 51, 5, 4, "Transition Metal", "Solid"],
  [24, "Cr", "Chromium", 52, 6, 4, "Transition Metal", "Solid"],
  [25, "Mn", "Manganese", 55, 7, 4, "Transition Metal", "Solid"],
  [26, "Fe", "Iron", 56, 8, 4, "Transition Metal", "Solid"],
  [27, "Co", "Cobalt", 59, 9, 4, "Transition Metal", "Solid"],
  [28, "Ni", "Nickel", 59, 10, 4, "Transition Metal", "Solid"],
  [29, "Cu", "Copper", 63.5, 11, 4, "Transition Metal", "Solid"],
  [30, "Zn", "Zinc", 65, 12, 4, "Transition Metal", "Solid"],
  [31, "Ga", "Gallium", 70, 13, 4, "Post-Transition Metal", "Solid"],
  [32, "Ge", "Germanium", 73, 14, 4, "Metalloid", "Solid"],
  [33, "As", "Arsenic", 75, 15, 4, "Metalloid", "Solid"],
  [34, "Se", "Selenium", 79, 16, 4, "Nonmetal", "Solid"],
  [35, "Br", "Bromine", 80, 17, 4, "Halogen", "Liquid"],
  [36, "Kr", "Krypton", 84, 18, 4, "Noble Gas", "Gas"],
  [37, "Rb", "Rubidium", 85, 1, 5, "Alkali Metal", "Solid"],
  [38, "Sr", "Strontium", 88, 2, 5, "Alkaline Earth Metal", "Solid"],
  [39, "Y", "Yttrium", 89, 3, 5, "Transition Metal", "Solid"],
  [40, "Zr", "Zirconium", 91, 4, 5, "Transition Metal", "Solid"],
  [41, "Nb", "Niobium", 93, 5, 5, "Transition Metal", "Solid"],
  [42, "Mo", "Molybdenum", 96, 6, 5, "Transition Metal", "Solid"],
  [43, "Tc", "Technetium", 98, 7, 5, "Transition Metal", "Solid"],
  [44, "Ru", "Ruthenium", 101, 8, 5, "Transition Metal", "Solid"],
  [45, "Rh", "Rhodium", 103, 9, 5, "Transition Metal", "Solid"],
  [46, "Pd", "Palladium", 106, 10, 5, "Transition Metal", "Solid"],
  [47, "Ag", "Silver", 108, 11, 5, "Transition Metal", "Solid"],
  [48, "Cd", "Cadmium", 112, 12, 5, "Transition Metal", "Solid"],
  [49, "In", "Indium", 115, 13, 5, "Post-Transition Metal", "Solid"],
  [50, "Sn", "Tin", 119, 14, 5, "Post-Transition Metal", "Solid"],
  [51, "Sb", "Antimony", 122, 15, 5, "Metalloid", "Solid"],
  [52, "Te", "Tellurium", 128, 16, 5, "Metalloid", "Solid"],
  [53, "I", "Iodine", 127, 17, 5, "Halogen", "Solid"],
  [54, "Xe", "Xenon", 131, 18, 5, "Noble Gas", "Gas"],
  [55, "Cs", "Cesium", 133, 1, 6, "Alkali Metal", "Solid"],
  [56, "Ba", "Barium", 137, 2, 6, "Alkaline Earth Metal", "Solid"],
  [57, "La", "Lanthanum", 139, 3, 6, "Lanthanide", "Solid"],
  [58, "Ce", "Cerium", 140, 3, 6, "Lanthanide", "Solid"],
  [59, "Pr", "Praseodymium", 141, 3, 6, "Lanthanide", "Solid"],
  [60, "Nd", "Neodymium", 144, 3, 6, "Lanthanide", "Solid"],
  [61, "Pm", "Promethium", 145, 3, 6, "Lanthanide", "Solid"],
  [62, "Sm", "Samarium", 150, 3, 6, "Lanthanide", "Solid"],
  [63, "Eu", "Europium", 152, 3, 6, "Lanthanide", "Solid"],
  [64, "Gd", "Gadolinium", 157, 3, 6, "Lanthanide", "Solid"],
  [65, "Tb", "Terbium", 159, 3, 6, "Lanthanide", "Solid"],
  [66, "Dy", "Dysprosium", 163, 3, 6, "Lanthanide", "Solid"],
  [67, "Ho", "Holmium", 165, 3, 6, "Lanthanide", "Solid"],
  [68, "Er", "Erbium", 167, 3, 6, "Lanthanide", "Solid"],
  [69, "Tm", "Thulium", 169, 3, 6, "Lanthanide", "Solid"],
  [70, "Yb", "Ytterbium", 173, 3, 6, "Lanthanide", "Solid"],
  [71, "Lu", "Lutetium", 175, 3, 6, "Lanthanide", "Solid"],
  [72, "Hf", "Hafnium", 178, 4, 6, "Transition Metal", "Solid"],
  [73, "Ta", "Tantalum", 181, 5, 6, "Transition Metal", "Solid"],
  [74, "W", "Tungsten", 184, 6, 6, "Transition Metal", "Solid"],
  [75, "Re", "Rhenium", 186, 7, 6, "Transition Metal", "Solid"],
  [76, "Os", "Osmium", 190, 8, 6, "Transition Metal", "Solid"],
  [77, "Ir", "Iridium", 192, 9, 6, "Transition Metal", "Solid"],
  [78, "Pt", "Platinum", 195, 10, 6, "Transition Metal", "Solid"],
  [79, "Au", "Gold", 197, 11, 6, "Transition Metal", "Solid"],
  [80, "Hg", "Mercury", 201, 12, 6, "Transition Metal", "Liquid"],
  [81, "Tl", "Thallium", 204, 13, 6, "Post-Transition Metal", "Solid"],
  [82, "Pb", "Lead", 207, 14, 6, "Post-Transition Metal", "Solid"],
  [83, "Bi", "Bismuth", 209, 15, 6, "Post-Transition Metal", "Solid"],
  [84, "Po", "Polonium", 209, 16, 6, "Post-Transition Metal", "Solid"],
  [85, "At", "Astatine", 210, 17, 6, "Halogen", "Solid"],
  [86, "Rn", "Radon", 222, 18, 6, "Noble Gas", "Gas"],
  [87, "Fr", "Francium", 223, 1, 7, "Alkali Metal", "Solid"],
  [88, "Ra", "Radium", 226, 2, 7, "Alkaline Earth Metal", "Solid"],
  [89, "Ac", "Actinium", 227, 3, 7, "Actinide", "Solid"],
  [90, "Th", "Thorium", 232, 3, 7, "Actinide", "Solid"],
  [91, "Pa", "Protactinium", 231, 3, 7, "Actinide", "Solid"],
  [92, "U", "Uranium", 238, 3, 7, "Actinide", "Solid"],
  [93, "Np", "Neptunium", 237, 3, 7, "Actinide", "Solid"],
  [94, "Pu", "Plutonium", 244, 3, 7, "Actinide", "Solid"],
  [95, "Am", "Americium", 243, 3, 7, "Actinide", "Solid"],
  [96, "Cm", "Curium", 247, 3, 7, "Actinide", "Solid"],
  [97, "Bk", "Berkelium", 247, 3, 7, "Actinide", "Solid"],
  [98, "Cf", "Californium", 251, 3, 7, "Actinide", "Solid"],
  [99, "Es", "Einsteinium", 252, 3, 7, "Actinide", "Solid"],
  [100, "Fm", "Fermium", 257, 3, 7, "Actinide", "Solid"],
  [101, "Md", "Mendelevium", 258, 3, 7, "Actinide", "Solid"],
  [102, "No", "Nobelium", 259, 3, 7, "Actinide", "Solid"],
  [103, "Lr", "Lawrencium", 266, 3, 7, "Actinide", "Solid"],
  [104, "Rf", "Rutherfordium", 267, 4, 7, "Transition Metal", "Solid"],
  [105, "Db", "Dubnium", 268, 5, 7, "Transition Metal", "Solid"],
  [106, "Sg", "Seaborgium", 269, 6, 7, "Transition Metal", "Solid"],
  [107, "Bh", "Bohrium", 270, 7, 7, "Transition Metal", "Solid"],
  [108, "Hs", "Hassium", 277, 8, 7, "Transition Metal", "Solid"],
  [109, "Mt", "Meitnerium", 278, 9, 7, "Transition Metal", "Solid"],
  [110, "Ds", "Darmstadtium", 281, 10, 7, "Transition Metal", "Solid"],
  [111, "Rg", "Roentgenium", 282, 11, 7, "Transition Metal", "Solid"],
  [112, "Cn", "Copernicium", 285, 12, 7, "Transition Metal", "Solid"],
  [113, "Nh", "Nihonium", 286, 13, 7, "Post-Transition Metal", "Solid"],
  [114, "Fl", "Flerovium", 289, 14, 7, "Post-Transition Metal", "Solid"],
  [115, "Mc", "Moscovium", 290, 15, 7, "Post-Transition Metal", "Solid"],
  [116, "Lv", "Livermorium", 293, 16, 7, "Post-Transition Metal", "Solid"],
  [117, "Ts", "Tennessine", 294, 17, 7, "Halogen", "Solid"],
  [118, "Og", "Oganesson", 294, 18, 7, "Noble Gas", "Solid"],
];

export const ELEMENTS: readonly ElementFact[] = RAW_ELEMENTS.map(
  ([number, symbol, name, mass, group, period, category, state]) => ({
    number,
    symbol,
    name,
    mass,
    group,
    period,
    category,
    state,
  }),
);

export const COMPOUNDS: readonly CompoundFact[] = [
  { formula: "H2O", name: "Water", molarMass: 18, kind: "Covalent oxide", use: "Universal solvent essential for all known life." },
  { formula: "CO2", name: "Carbon Dioxide", molarMass: 44, kind: "Acidic oxide", use: "Used by plants in photosynthesis and in carbonated beverages." },
  { formula: "NaCl", name: "Sodium Chloride", molarMass: 58.5, kind: "Ionic salt", use: "Common table salt used in cooking and food preservation." },
  { formula: "NH3", name: "Ammonia", molarMass: 17, kind: "Weak base", use: "Key feedstock for agricultural fertilizers and cleaning agents." },
  { formula: "CH4", name: "Methane", molarMass: 16, kind: "Alkane hydrocarbon", use: "Primary component of natural gas." },
  { formula: "H2SO4", name: "Sulfuric Acid", molarMass: 98, kind: "Strong diprotic acid", use: "Used in lead-acid batteries and industrial fertilizer synthesis." },
  { formula: "HCl", name: "Hydrochloric Acid", molarMass: 36.5, kind: "Strong monoprotic acid", use: "Present in human gastric juice to aid digestion." },
  { formula: "NaOH", name: "Sodium Hydroxide", molarMass: 40, kind: "Strong alkali (caustic soda)", use: "Used in soap making (saponification) and paper manufacturing." },
  { formula: "CaCO3", name: "Calcium Carbonate", molarMass: 100, kind: "Carbonate salt", use: "Main mineral in limestone, chalk, and marble." },
  { formula: "NaHCO3", name: "Sodium Bicarbonate", molarMass: 84, kind: "Amphoteric salt", use: "Baking soda used as a leavening agent and antacid." },
  { formula: "C6H12O6", name: "Glucose", molarMass: 180, kind: "Monosaccharide sugar", use: "Primary cellular energy source metabolized during respiration." },
  { formula: "C2H5OH", name: "Ethanol", molarMass: 46, kind: "Alcohol", use: "Used as a disinfectant, solvent, and biofuel." },
  { formula: "HNO3", name: "Nitric Acid", molarMass: 63, kind: "Strong oxidizing acid", use: "Used in fertilizer production and metal etching." },
  { formula: "O3", name: "Ozone", molarMass: 48, kind: "Allotrope of oxygen", use: "Forms Earth's stratospheric shield absorbing ultraviolet radiation." },
  { formula: "H2O2", name: "Hydrogen Peroxide", molarMass: 34, kind: "Peroxide oxidizer", use: "Antiseptic and bleaching agent." },
  { formula: "CO", name: "Carbon Monoxide", molarMass: 28, kind: "Neutral oxide", use: "Colorless toxic gas produced by incomplete fuel combustion." },
  { formula: "SO2", name: "Sulfur Dioxide", molarMass: 64, kind: "Acidic gas", use: "Contributes to acid rain and used to manufacture sulfuric acid." },
  { formula: "CaO", name: "Calcium Oxide (Quicklime)", molarMass: 56, kind: "Basic oxide", use: "Used in cement production and soil neutralization." },
  { formula: "KOH", name: "Potassium Hydroxide", molarMass: 56, kind: "Strong alkali", use: "Used in liquid soap production and alkaline batteries." },
  { formula: "MgO", name: "Magnesium Oxide", molarMass: 40, kind: "Basic oxide", use: "Refractory material and medical antacid." },
  { formula: "Fe2O3", name: "Iron(III) Oxide", molarMass: 160, kind: "Metallic oxide", use: "Main component of rust and hematite iron ore." },
  { formula: "CH3COOH", name: "Acetic Acid (Ethanoic Acid)", molarMass: 60, kind: "Weak organic acid", use: "Gives vinegar its characteristic sour taste." },
  { formula: "Na2CO3", name: "Sodium Carbonate (Washing Soda)", molarMass: 106, kind: "Alkaline carbonate", use: "Used in glass manufacturing and water softening." },
  { formula: "KMnO4", name: "Potassium Permanganate", molarMass: 158, kind: "Strong oxidizing agent", use: "Deep purple water disinfectant and laboratory reagent." },
  { formula: "AgNO3", name: "Silver Nitrate", molarMass: 170, kind: "Ionic salt", use: "Used to test for halide ions in analytical chemistry." },
  { formula: "CuSO4", name: "Copper(II) Sulfate", molarMass: 159.5, kind: "Transition metal salt", use: "Blue crystalline fungicide and electrolyte." },
  { formula: "Ca(OH)2", name: "Calcium Hydroxide (Slaked Lime)", molarMass: 74, kind: "Base (limewater)", use: "Turns milky when bubbled with carbon dioxide gas." },
  { formula: "N2O", name: "Nitrous Oxide", molarMass: 44, kind: "Oxide gas", use: "Known as laughing gas and used as a dental anesthetic." },
  { formula: "C3H8", name: "Propane", molarMass: 44, kind: "Alkane fuel", use: "Liquefied petroleum gas (LPG) widely used for cooking." },
  { formula: "SiO2", name: "Silicon Dioxide (Silica)", molarMass: 60, kind: "Giant covalent network", use: "Primary constituent of quartz sand and glass." },
];
