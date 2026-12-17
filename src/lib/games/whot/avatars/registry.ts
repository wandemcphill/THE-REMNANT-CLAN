/**
 * Reusable Registry for the 10 Adult Nigerian 3D Avatars.
 * Every avatar maps to verified ara3d@0.29.1 character schema parameters
 * (real Ara garments, skins, hairstyles, accessories, and animations — ZERO Mixamo).
 */

export type AvatarAgeGroup = 'young_adult' | 'mature_adult';
export type AvatarOutfitCategory = 'modern' | 'traditional';
export type AvatarCultureCategory = 'Modern Nigerian' | 'Yoruba' | 'Hausa' | 'Igbo';

export type AvatarAnimationState =
  | 'standing_idle'
  | 'seated_idle'
  | 'looking_around'
  | 'talking'
  | 'smiling'
  | 'laughing'
  | 'celebrating'
  | 'clapping'
  | 'thinking'
  | 'react_card'
  | 'disappointed'
  | 'victory'
  | 'defeat'
  | 'walking';

export interface AvatarVisualPalette {
  skinHex: string;
  hairHex: string;
  primaryGarmentHex: string;
  secondaryGarmentHex: string;
  accentHex: string;
  headwear: 'none' | 'fila' | 'gele' | 'hausa_cap' | 'hijab_scarf' | 'igbo_red_cap' | 'ichafu';
  garmentSilhouette:
    | 'modern_dress'
    | 'modern_casual'
    | 'modern_kaftan'
    | 'agbada'
    | 'iro_buba'
    | 'babban_riga'
    | 'northern_modest_gown'
    | 'isi_agu'
    | 'igbo_wrapper_blouse';
  hasCoralBeads?: boolean;
  hasGoldJewelry?: boolean;
  hasBeard?: boolean;
  bodyBuild: 'slim' | 'average' | 'broad';
  heightScale: number;
  gender: 'female' | 'male';
}

export interface AvatarCustomisationState {
  skinTint: string;
  outfitPrimaryHex: string;
  outfitAccentHex: string;
  heightScale: number; // 0.92..1.08
  accessoriesEnabled: boolean;
}

export interface NigerianAvatarSpec {
  readonly avatarId: string;
  readonly displayName: string;
  readonly roleSubtitle: string;
  readonly ageYears: number; // Strictly >= 18
  readonly ageGroup: AvatarAgeGroup;
  readonly outfitCategory: AvatarOutfitCategory;
  readonly cultureCategory: AvatarCultureCategory;
  readonly culturalNotes: string;
  readonly modelUrl: string;
  readonly araSpecUrl: string;
  /** Schema-valid ara3d@0.29.1 character specification (kind: "ara-character", version: 1). */
  readonly araCharacterSpec: {
    kind: 'ara-character';
    version: 1;
    params: Record<string, unknown>;
  };
  /** Mapped Ara 3D clip IDs verified from `npx ara3d animations` (261 clips). */
  readonly animationManifest: Readonly<Record<AvatarAnimationState, string>>;
  readonly detailVariants: {
    high: string;
    medium: string;
    low: string;
  };
  readonly visualPalette: AvatarVisualPalette;
  readonly supportedCustomisation: {
    skinSwatches: readonly string[];
    outfitPrimarySwatches: readonly string[];
    outfitAccentSwatches: readonly string[];
    minHeightScale: number;
    maxHeightScale: number;
  };
}

export const SHARED_ARA_ANIMATION_MANIFEST: Readonly<Record<AvatarAnimationState, string>> = {
  standing_idle: 'idle',
  seated_idle: 'sit_idle',
  looking_around: 'look_around',
  talking: 'talk_gestures',
  smiling: 'idle',
  laughing: 'laugh',
  celebrating: 'cheer',
  clapping: 'clap',
  thinking: 'look_around',
  react_card: 'point',
  disappointed: 'cry',
  victory: 'cheer',
  defeat: 'cry',
  walking: 'walk',
};

const AFRICAN_SKIN_SWATCHES = ['#5C3824', '#6E432C', '#815238', '#4A2B1B', '#926145'] as const;

export const NIGERIAN_AVATAR_REGISTRY: readonly NigerianAvatarSpec[] = [
  // GROUP A — MODERN NIGERIAN CHARACTERS (4)
  {
    avatarId: 'modern_female_young',
    displayName: 'Adaora Obi',
    roleSubtitle: 'Young Modern Nigerian Woman · 26',
    ageYears: 26,
    ageGroup: 'young_adult',
    outfitCategory: 'modern',
    cultureCategory: 'Modern Nigerian',
    culturalNotes: 'Contemporary Lagos creative wearing an Ankara-accented peplum top, tailored trousers, box braids, and gold hoops.',
    modelUrl: '/assets/avatars/glb/modern_female_young.glb',
    araSpecUrl: '/assets/avatars/ara/modern_female_young.ara.json',
    araCharacterSpec: {
      kind: 'ara-character',
      version: 1,
      params: {
        name: 'Adaora Obi',
        gender: 0,
        ageYears: 26,
        african: 1,
        asian: 0,
        caucasian: 0,
        skin: 'young_african_female',
        hair: 'box_braids',
        hairColor: '#171413',
        eyes: 'darkbrown',
        earrings: 'small_hoops',
        earringMetal: 'gold',
        outfit: 'set_ankara_peplum',
        shoes: 'heels',
        accessories: ['watch_gold', 'bangles'],
        garmentStyles: {
          set_ankara_peplum: { pattern: 'ankara_floral', color: '#C94228', color2: '#F5C542' },
        },
        rig: 'game_lite',
        teeth: 'none',
        tongue: false,
        faceShapes: false,
        speechShapes: false,
        detail: 'low',
      },
    },
    animationManifest: SHARED_ARA_ANIMATION_MANIFEST,
    detailVariants: { high: 'high', medium: 'medium', low: 'low' },
    visualPalette: {
      skinHex: '#6E432C',
      hairHex: '#181412',
      primaryGarmentHex: '#C94228',
      secondaryGarmentHex: '#1E2430',
      accentHex: '#F5C542',
      headwear: 'none',
      garmentSilhouette: 'modern_dress',
      hasGoldJewelry: true,
      bodyBuild: 'slim',
      heightScale: 0.98,
      gender: 'female',
    },
    supportedCustomisation: {
      skinSwatches: AFRICAN_SKIN_SWATCHES,
      outfitPrimarySwatches: ['#C94228', '#1F6F5B', '#284B7A', '#8B2635'],
      outfitAccentSwatches: ['#F5C542', '#E8D5B7', '#2CEAA3'],
      minHeightScale: 0.93,
      maxHeightScale: 1.05,
    },
  },
  {
    avatarId: 'modern_female_mature',
    displayName: 'Folake Adeyemi',
    roleSubtitle: 'Mature Modern Nigerian Woman · 56',
    ageYears: 56,
    ageGroup: 'mature_adult',
    outfitCategory: 'modern',
    cultureCategory: 'Modern Nigerian',
    culturalNotes: 'Poised contemporary Nigerian matriarch in an emerald silk blouse, midi skirt, sculpted bun, and pearl-gold jewellery.',
    modelUrl: '/assets/avatars/glb/modern_female_mature.glb',
    araSpecUrl: '/assets/avatars/ara/modern_female_mature.ara.json',
    araCharacterSpec: {
      kind: 'ara-character',
      version: 1,
      params: {
        name: 'Folake Adeyemi',
        gender: 0,
        ageYears: 56,
        african: 1,
        asian: 0,
        caucasian: 0,
        skin: 'middleage_african_female',
        hair: 'elvs_reverse_french_braid_bun',
        hairColor: '#231F1D',
        eyes: 'darkbrown',
        earrings: 'pearl_drops',
        earringMetal: 'gold',
        outfit: 'none',
        top: 'silk_blouse',
        bottom: 'pencil_skirt_midi',
        shoes: 'loafers',
        accessories: ['gold_necklace', 'watch_gold'],
        garmentStyles: {
          silk_blouse: { pattern: 'satin', color: '#1B6B56', color2: '#F5C542' },
          pencil_skirt_midi: { pattern: 'solid', color: '#1A1C22' },
        },
        rig: 'game_lite',
        teeth: 'none',
        tongue: false,
        faceShapes: false,
        speechShapes: false,
        detail: 'low',
      },
    },
    animationManifest: SHARED_ARA_ANIMATION_MANIFEST,
    detailVariants: { high: 'high', medium: 'medium', low: 'low' },
    visualPalette: {
      skinHex: '#7B4C33',
      hairHex: '#2A2524',
      primaryGarmentHex: '#1B6B56',
      secondaryGarmentHex: '#1C1E26',
      accentHex: '#F5C542',
      headwear: 'none',
      garmentSilhouette: 'modern_dress',
      hasGoldJewelry: true,
      bodyBuild: 'average',
      heightScale: 0.99,
      gender: 'female',
    },
    supportedCustomisation: {
      skinSwatches: AFRICAN_SKIN_SWATCHES,
      outfitPrimarySwatches: ['#1B6B56', '#6A233A', '#263C63', '#8A5B20'],
      outfitAccentSwatches: ['#F5C542', '#EFE6D5', '#D97B48'],
      minHeightScale: 0.93,
      maxHeightScale: 1.05,
    },
  },
  {
    avatarId: 'modern_male_young',
    displayName: 'Chidi Eze',
    roleSubtitle: 'Young Modern Nigerian Man · 27',
    ageYears: 27,
    ageGroup: 'young_adult',
    outfitCategory: 'modern',
    cultureCategory: 'Modern Nigerian',
    culturalNotes: 'Relaxed contemporary Lagos young adult in a tailored short-sleeve camp shirt, dark denim, sneakers, and clean fade.',
    modelUrl: '/assets/avatars/glb/modern_male_young.glb',
    araSpecUrl: '/assets/avatars/ara/modern_male_young.ara.json',
    araCharacterSpec: {
      kind: 'ara-character',
      version: 1,
      params: {
        name: 'Chidi Eze',
        gender: 1,
        ageYears: 27,
        african: 1,
        asian: 0,
        caucasian: 0,
        skin: 'young_african_male',
        hair: 'buzz',
        hairColor: '#141212',
        facialHair: 'mustache_stubble',
        beardColor: '#141212',
        eyes: 'blackbrown',
        outfit: 'none',
        top: 'camp_shirt',
        bottom: 'baggy_jeans',
        shoes: 'sneakers',
        accessories: ['watch_gold', 'wrist_beads'],
        garmentStyles: {
          camp_shirt: { pattern: 'tropical', color: '#22476B', color2: '#E8B84B' },
          baggy_jeans: { pattern: 'denim', color: '#1F2633' },
        },
        rig: 'game_lite',
        teeth: 'none',
        tongue: false,
        faceShapes: false,
        speechShapes: false,
        detail: 'low',
      },
    },
    animationManifest: SHARED_ARA_ANIMATION_MANIFEST,
    detailVariants: { high: 'high', medium: 'medium', low: 'low' },
    visualPalette: {
      skinHex: '#5A3622',
      hairHex: '#151210',
      primaryGarmentHex: '#22476B',
      secondaryGarmentHex: '#1F2530',
      accentHex: '#F5C542',
      headwear: 'none',
      garmentSilhouette: 'modern_casual',
      hasBeard: true,
      bodyBuild: 'average',
      heightScale: 1.03,
      gender: 'male',
    },
    supportedCustomisation: {
      skinSwatches: AFRICAN_SKIN_SWATCHES,
      outfitPrimarySwatches: ['#22476B', '#205A4B', '#7C2B22', '#3A3A44'],
      outfitAccentSwatches: ['#F5C542', '#2CEAA3', '#FF4D2E'],
      minHeightScale: 0.96,
      maxHeightScale: 1.08,
    },
  },
  {
    avatarId: 'modern_male_mature',
    displayName: 'Babatunde Alabi',
    roleSubtitle: 'Mature Modern Nigerian Man · 59',
    ageYears: 59,
    ageGroup: 'mature_adult',
    outfitCategory: 'modern',
    cultureCategory: 'Modern Nigerian',
    culturalNotes: 'Distinguished senior gentleman in a tailored everyday Nigerian senator kaftan, loafers, and gold wristwatch.',
    modelUrl: '/assets/avatars/glb/modern_male_mature.glb',
    araSpecUrl: '/assets/avatars/ara/modern_male_mature.ara.json',
    araCharacterSpec: {
      kind: 'ara-character',
      version: 1,
      params: {
        name: 'Babatunde Alabi',
        gender: 1,
        ageYears: 59,
        african: 1,
        asian: 0,
        caucasian: 0,
        skin: 'middleage_african_male',
        hair: 'short01',
        hairColor: '#4A4948',
        facialHair: 'mustache_stubble',
        beardColor: '#585756',
        eyes: 'darkbrown',
        outfit: 'none',
        top: 'tunic',
        bottom: 'trousers',
        shoes: 'loafers',
        accessories: ['watch_gold', 'gold_ring'],
        garmentStyles: {
          tunic: { pattern: 'solid', color: '#2F3640', color2: '#C8A348' },
          trousers: { pattern: 'solid', color: '#252B33' },
        },
        rig: 'game_lite',
        teeth: 'none',
        tongue: false,
        faceShapes: false,
        speechShapes: false,
        detail: 'low',
      },
    },
    animationManifest: SHARED_ARA_ANIMATION_MANIFEST,
    detailVariants: { high: 'high', medium: 'medium', low: 'low' },
    visualPalette: {
      skinHex: '#633C26',
      hairHex: '#595857',
      primaryGarmentHex: '#2E3642',
      secondaryGarmentHex: '#232932',
      accentHex: '#D8B256',
      headwear: 'none',
      garmentSilhouette: 'modern_kaftan',
      hasBeard: true,
      bodyBuild: 'broad',
      heightScale: 1.04,
      gender: 'male',
    },
    supportedCustomisation: {
      skinSwatches: AFRICAN_SKIN_SWATCHES,
      outfitPrimarySwatches: ['#2E3642', '#4D3B2E', '#1E463B', '#54262E'],
      outfitAccentSwatches: ['#D8B256', '#E5DEC9', '#2CEAA3'],
      minHeightScale: 0.96,
      maxHeightScale: 1.08,
    },
  },

  // GROUP B — YORUBA TRADITIONAL CHARACTERS (2)
  {
    avatarId: 'yoruba_male_adewale',
    displayName: 'Adewale Ogunleye',
    roleSubtitle: 'Yoruba Traditional · Agbada & Fila · 39',
    ageYears: 39,
    ageGroup: 'young_adult',
    outfitCategory: 'traditional',
    cultureCategory: 'Yoruba',
    culturalNotes: 'Authentic Yoruba Aso-oke Agbada silhouette with gold embroidery, traditional tilted Fila cap, coral wrist beads, and loafers.',
    modelUrl: '/assets/avatars/glb/yoruba_male_adewale.glb',
    araSpecUrl: '/assets/avatars/ara/yoruba_male_adewale.ara.json',
    araCharacterSpec: {
      kind: 'ara-character',
      version: 1,
      params: {
        name: 'Adewale Ogunleye',
        gender: 1,
        ageYears: 39,
        african: 1,
        asian: 0,
        caucasian: 0,
        skin: 'young_african_male',
        hair: 'buzz',
        hairColor: '#151212',
        facialHair: 'mustache_stubble',
        beardColor: '#151212',
        eyes: 'darkbrown',
        outfit: 'none',
        top: 'long_tunic',
        bottom: 'trousers',
        shoes: 'loafers',
        accessories: ['fila_cap', 'shoulder_drape', 'coral_beads', 'wrist_beads', 'watch_gold'],
        garmentStyles: {
          long_tunic: { pattern: 'asooke', color: '#1F2F57', color2: '#F5C542' },
          trousers: { pattern: 'asooke', color: '#1A2748', color2: '#F5C542' },
          fila_cap: { pattern: 'asooke', color: '#1F2F57', color2: '#F5C542' },
          shoulder_drape: { pattern: 'ankara', color: '#243663', color2: '#F5C542' },
        },
        rig: 'game_lite',
        teeth: 'none',
        tongue: false,
        faceShapes: false,
        speechShapes: false,
        detail: 'low',
      },
    },
    animationManifest: SHARED_ARA_ANIMATION_MANIFEST,
    detailVariants: { high: 'high', medium: 'medium', low: 'low' },
    visualPalette: {
      skinHex: '#593420',
      hairHex: '#151212',
      primaryGarmentHex: '#1F2F57',
      secondaryGarmentHex: '#182442',
      accentHex: '#F5C542',
      headwear: 'fila',
      garmentSilhouette: 'agbada',
      hasCoralBeads: true,
      hasBeard: true,
      bodyBuild: 'broad',
      heightScale: 1.05,
      gender: 'male',
    },
    supportedCustomisation: {
      skinSwatches: AFRICAN_SKIN_SWATCHES,
      outfitPrimarySwatches: ['#1F2F57', '#5E1B28', '#EFE6D2', '#1B4B3F'],
      outfitAccentSwatches: ['#F5C542', '#C98A2C', '#B8332A'],
      minHeightScale: 0.96,
      maxHeightScale: 1.08,
    },
  },
  {
    avatarId: 'yoruba_female_funmilayo',
    displayName: 'Funmilayo Kolawole',
    roleSubtitle: 'Yoruba Traditional · Iro, Buba & Gele · 34',
    ageYears: 34,
    ageGroup: 'young_adult',
    outfitCategory: 'traditional',
    cultureCategory: 'Yoruba',
    culturalNotes: 'Yoruba Aso-ebi Iro and Buba ensemble with sculpted layered Gele headtie, coral bead necklace, gold bangles, and ceremonial sheen.',
    modelUrl: '/assets/avatars/glb/yoruba_female_funmilayo.glb',
    araSpecUrl: '/assets/avatars/ara/yoruba_female_funmilayo.ara.json',
    araCharacterSpec: {
      kind: 'ara-character',
      version: 1,
      params: {
        name: 'Funmilayo Kolawole',
        gender: 0,
        ageYears: 34,
        african: 1,
        asian: 0,
        caucasian: 0,
        skin: 'young_african_female',
        hair: 'cornrows',
        hairColor: '#161312',
        eyes: 'darkbrown',
        earrings: 'pearl_drops',
        earringMetal: 'gold',
        outfit: 'set_aso_ebi',
        shoes: 'heels',
        accessories: ['gele', 'coral_beads', 'bangles', 'gold_ring'],
        garmentStyles: {
          set_aso_ebi: { pattern: 'damask', color: '#8A1C32', color2: '#F5C542' },
          gele: { pattern: 'asooke', color: '#D49E2A', color2: '#8A1C32' },
        },
        rig: 'game_lite',
        teeth: 'none',
        tongue: false,
        faceShapes: false,
        speechShapes: false,
        detail: 'low',
      },
    },
    animationManifest: SHARED_ARA_ANIMATION_MANIFEST,
    detailVariants: { high: 'high', medium: 'medium', low: 'low' },
    visualPalette: {
      skinHex: '#6A402A',
      hairHex: '#181412',
      primaryGarmentHex: '#8A1C32',
      secondaryGarmentHex: '#691425',
      accentHex: '#F5C542',
      headwear: 'gele',
      garmentSilhouette: 'iro_buba',
      hasCoralBeads: true,
      hasGoldJewelry: true,
      bodyBuild: 'average',
      heightScale: 1.0,
      gender: 'female',
    },
    supportedCustomisation: {
      skinSwatches: AFRICAN_SKIN_SWATCHES,
      outfitPrimarySwatches: ['#8A1C32', '#1C4E5A', '#4A245E', '#1E5B43'],
      outfitAccentSwatches: ['#F5C542', '#E6B95C', '#FF6B4A'],
      minHeightScale: 0.93,
      maxHeightScale: 1.05,
    },
  },

  // GROUP C — HAUSA TRADITIONAL CHARACTERS (2)
  {
    avatarId: 'hausa_male_ibrahim',
    displayName: 'Ibrahim Danjuma',
    roleSubtitle: 'Hausa Traditional · Babban Riga & Kufi · 44',
    ageYears: 44,
    ageGroup: 'young_adult',
    outfitCategory: 'traditional',
    cultureCategory: 'Hausa',
    culturalNotes: 'Northern Nigerian embroidered Babban Riga in cream-ivory damask with woven Hausa Zanna/Kufi cap and traditional leather sandals.',
    modelUrl: '/assets/avatars/glb/hausa_male_ibrahim.glb',
    araSpecUrl: '/assets/avatars/ara/hausa_male_ibrahim.ara.json',
    araCharacterSpec: {
      kind: 'ara-character',
      version: 1,
      params: {
        name: 'Ibrahim Danjuma',
        gender: 1,
        ageYears: 44,
        african: 1,
        asian: 0,
        caucasian: 0,
        skin: 'middleage_african_male',
        hair: 'buzz',
        hairColor: '#181615',
        facialHair: 'mustache_stubble',
        beardColor: '#1C1918',
        eyes: 'darkbrown',
        outfit: 'set_thobe',
        shoes: 'sandals',
        accessories: ['fila_cap', 'watch_gold'],
        garmentStyles: {
          set_thobe: { pattern: 'linen', color: '#E8DFC8', color2: '#B58932' },
          fila_cap: { pattern: 'asooke', color: '#8C6226', color2: '#F5C542' },
        },
        rig: 'game_lite',
        teeth: 'none',
        tongue: false,
        faceShapes: false,
        speechShapes: false,
        detail: 'low',
      },
    },
    animationManifest: SHARED_ARA_ANIMATION_MANIFEST,
    detailVariants: { high: 'high', medium: 'medium', low: 'low' },
    visualPalette: {
      skinHex: '#7A4F36',
      hairHex: '#1A1614',
      primaryGarmentHex: '#EAE1CA',
      secondaryGarmentHex: '#D5C7A6',
      accentHex: '#B6892E',
      headwear: 'hausa_cap',
      garmentSilhouette: 'babban_riga',
      hasBeard: true,
      bodyBuild: 'average',
      heightScale: 1.05,
      gender: 'male',
    },
    supportedCustomisation: {
      skinSwatches: AFRICAN_SKIN_SWATCHES,
      outfitPrimarySwatches: ['#EAE1CA', '#2C4A5E', '#1E463A', '#5E4B3C'],
      outfitAccentSwatches: ['#B6892E', '#F5C542', '#7E3524'],
      minHeightScale: 0.96,
      maxHeightScale: 1.08,
    },
  },
  {
    avatarId: 'hausa_female_amina',
    displayName: 'Amina Abdullahi',
    roleSubtitle: 'Hausa Traditional · Northern Modest Gown · 31',
    ageYears: 31,
    ageGroup: 'young_adult',
    outfitCategory: 'traditional',
    cultureCategory: 'Hausa',
    culturalNotes: 'Modest Northern Nigerian Atamfa/Damask flowing dress with matching draped headscarf (Lafaya/Hijab) and subtle gold accents.',
    modelUrl: '/assets/avatars/glb/hausa_female_amina.glb',
    araSpecUrl: '/assets/avatars/ara/hausa_female_amina.ara.json',
    araCharacterSpec: {
      kind: 'ara-character',
      version: 1,
      params: {
        name: 'Amina Abdullahi',
        gender: 0,
        ageYears: 31,
        african: 1,
        asian: 0,
        caucasian: 0,
        skin: 'young_african_female',
        hair: 'cornrows',
        hairColor: '#171413',
        eyes: 'darkbrown',
        earrings: 'studs',
        earringMetal: 'gold',
        outfit: 'set_ankara_gown',
        shoes: 'sandals',
        accessories: ['gele', 'neck_scarf', 'bangles', 'gold_ring'],
        garmentStyles: {
          set_ankara_gown: { pattern: 'ankara_floral', color: '#1B594B', color2: '#E3B857' },
          gele: { pattern: 'damask', color: '#D4A847', color2: '#1B594B' },
          neck_scarf: { pattern: 'solid', color: '#D4A847' },
        },
        rig: 'game_lite',
        teeth: 'none',
        tongue: false,
        faceShapes: false,
        speechShapes: false,
        detail: 'low',
      },
    },
    animationManifest: SHARED_ARA_ANIMATION_MANIFEST,
    detailVariants: { high: 'high', medium: 'medium', low: 'low' },
    visualPalette: {
      skinHex: '#84563B',
      hairHex: '#181412',
      primaryGarmentHex: '#1B594B',
      secondaryGarmentHex: '#15453A',
      accentHex: '#E5BC5E',
      headwear: 'hijab_scarf',
      garmentSilhouette: 'northern_modest_gown',
      hasGoldJewelry: true,
      bodyBuild: 'slim',
      heightScale: 0.99,
      gender: 'female',
    },
    supportedCustomisation: {
      skinSwatches: AFRICAN_SKIN_SWATCHES,
      outfitPrimarySwatches: ['#1B594B', '#6A2A48', '#223B5E', '#8E5A28'],
      outfitAccentSwatches: ['#E5BC5E', '#F2E7CF', '#C94B38'],
      minHeightScale: 0.93,
      maxHeightScale: 1.05,
    },
  },

  // GROUP D — IGBO TRADITIONAL CHARACTERS (2)
  {
    avatarId: 'igbo_male_emeka',
    displayName: 'Emeka Nwosu',
    roleSubtitle: 'Igbo Traditional · Isi Agu & Red Cap · 41',
    ageYears: 41,
    ageGroup: 'young_adult',
    outfitCategory: 'traditional',
    cultureCategory: 'Igbo',
    culturalNotes: 'Authentic Igbo Isi Agu black velvet tunic embossed with golden lion-head motifs, titled red cap (Okpu Mmee), coral beads, and trousers.',
    modelUrl: '/assets/avatars/glb/igbo_male_emeka.glb',
    araSpecUrl: '/assets/avatars/ara/igbo_male_emeka.ara.json',
    araCharacterSpec: {
      kind: 'ara-character',
      version: 1,
      params: {
        name: 'Emeka Nwosu',
        gender: 1,
        ageYears: 41,
        african: 1,
        asian: 0,
        caucasian: 0,
        skin: 'young_african_male',
        hair: 'buzz',
        hairColor: '#141212',
        facialHair: 'mustache_stubble',
        beardColor: '#141212',
        eyes: 'blackbrown',
        outfit: 'none',
        top: 'tunic',
        bottom: 'trousers',
        shoes: 'oxfords',
        accessories: ['fila_cap', 'coral_beads', 'wrist_beads', 'gold_ring'],
        garmentStyles: {
          tunic: { pattern: 'ankara', color: '#141318', color2: '#F5C542' },
          trousers: { pattern: 'solid', color: '#141318' },
          fila_cap: { pattern: 'solid', color: '#B31822' },
        },
        rig: 'game_lite',
        teeth: 'none',
        tongue: false,
        faceShapes: false,
        speechShapes: false,
        detail: 'low',
      },
    },
    animationManifest: SHARED_ARA_ANIMATION_MANIFEST,
    detailVariants: { high: 'high', medium: 'medium', low: 'low' },
    visualPalette: {
      skinHex: '#633B25',
      hairHex: '#141212',
      primaryGarmentHex: '#15141A',
      secondaryGarmentHex: '#111015',
      accentHex: '#F5C542',
      headwear: 'igbo_red_cap',
      garmentSilhouette: 'isi_agu',
      hasCoralBeads: true,
      hasBeard: true,
      bodyBuild: 'broad',
      heightScale: 1.04,
      gender: 'male',
    },
    supportedCustomisation: {
      skinSwatches: AFRICAN_SKIN_SWATCHES,
      outfitPrimarySwatches: ['#15141A', '#5C111C', '#182A4A', '#133B2C'],
      outfitAccentSwatches: ['#F5C542', '#D93B2B', '#E8D5A8'],
      minHeightScale: 0.96,
      maxHeightScale: 1.08,
    },
  },
  {
    avatarId: 'igbo_female_ngozi',
    displayName: 'Ngozi Umeh',
    roleSubtitle: 'Igbo Traditional · George Wrapper & Ichafu · 35',
    ageYears: 35,
    ageGroup: 'young_adult',
    outfitCategory: 'traditional',
    cultureCategory: 'Igbo',
    culturalNotes: 'Traditional Igbo lace blouse paired with embroidered George wrapper, pleated Ichafu headwrap, layered red coral beads (Jigida/Ere), and gold bangles.',
    modelUrl: '/assets/avatars/glb/igbo_female_ngozi.glb',
    araSpecUrl: '/assets/avatars/ara/igbo_female_ngozi.ara.json',
    araCharacterSpec: {
      kind: 'ara-character',
      version: 1,
      params: {
        name: 'Ngozi Umeh',
        gender: 0,
        ageYears: 35,
        african: 1,
        asian: 0,
        caucasian: 0,
        skin: 'young_african_female',
        hair: 'braid01',
        hairColor: '#161312',
        eyes: 'darkbrown',
        earrings: 'big_hoops',
        earringMetal: 'gold',
        outfit: 'none',
        top: 'lace_top',
        bottom: 'wrapper_long',
        shoes: 'heels',
        accessories: ['gele', 'coral_beads', 'wrist_beads', 'bangles'],
        garmentStyles: {
          lace_top: { pattern: 'lace', color: '#F5EFE2', color2: '#F5C542' },
          wrapper_long: { pattern: 'ankara', color: '#A6222B', color2: '#F5C542' },
          gele: { pattern: 'damask', color: '#A6222B', color2: '#F5C542' },
        },
        rig: 'game_lite',
        teeth: 'none',
        tongue: false,
        faceShapes: false,
        speechShapes: false,
        detail: 'low',
      },
    },
    animationManifest: SHARED_ARA_ANIMATION_MANIFEST,
    detailVariants: { high: 'high', medium: 'medium', low: 'low' },
    visualPalette: {
      skinHex: '#73462E',
      hairHex: '#181412',
      primaryGarmentHex: '#F3EBDC',
      secondaryGarmentHex: '#A6222B',
      accentHex: '#F5C542',
      headwear: 'ichafu',
      garmentSilhouette: 'igbo_wrapper_blouse',
      hasCoralBeads: true,
      hasGoldJewelry: true,
      bodyBuild: 'average',
      heightScale: 1.0,
      gender: 'female',
    },
    supportedCustomisation: {
      skinSwatches: AFRICAN_SKIN_SWATCHES,
      outfitPrimarySwatches: ['#F3EBDC', '#F5D88E', '#E3B4B8', '#DCE8E2'],
      outfitAccentSwatches: ['#A6222B', '#1F4B6E', '#1D5E45'],
      minHeightScale: 0.93,
      maxHeightScale: 1.05,
    },
  },
];

export function getAvatarById(avatarId: string): NigerianAvatarSpec {
  return NIGERIAN_AVATAR_REGISTRY.find((a) => a.avatarId === avatarId) ?? NIGERIAN_AVATAR_REGISTRY[0];
}
