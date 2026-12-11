/**
 * Registered runtime models (see assets.lock.json). Paths are stable Storage addresses served by
 * the project's asset sync; keep them complete here so saved previews can resolve every model.
 */
export const MODEL_URLS = {
  guest: '/manus-storage/public/game/sha256/d3b3a42916082ca8f7fcf481d14faba66ed1d4d472140e788fbe767a12d580ac.glb',
  slotMachine: '/manus-storage/public/game/sha256/ebb8e348f90c3c090245d00641eb2c7110b1acf0a46b8da129312ced0ed53760.glb',
  rouletteTable: '/manus-storage/public/game/sha256/0f3f75b3dadee431d2b73da66018fa8f43ba2b1254a40ae9ea22a03f2494b84a.glb',
  blackjackTable: '/manus-storage/public/game/sha256/d5c399ebfed528872c9eaadf04afc48bfe6e9644cdabc97ebe8764a0ebaceaa8.glb',
  pokerTable: '/manus-storage/public/game/sha256/73e0b9189a5585dd06752e58084de5f9012174f5216e429542dd50578a782765.glb',
  baccaratTable: '/manus-storage/public/game/sha256/7e1fc18ac9bf08e44d842fed4eb254302235a9bfa4397eef6d0908c60c7ab9ab.glb',
} as const

export type ModelKey = keyof typeof MODEL_URLS
