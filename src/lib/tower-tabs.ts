/** The control tower's sections (address ?tab=…). Shared by the screen and the server, which checks saved views. */
export const TOWER_TABS = ["queue", "board", "map", "chat", "pharmacies", "riders", "customers", "cases", "returns", "business", "ops", "reports", "handover", "activity", "compliance", "settings"] as const;
export type TowerTab = (typeof TOWER_TABS)[number];
