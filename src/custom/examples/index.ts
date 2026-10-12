// The worked example, assembled. Import it from src/custom/index.ts and
// spread it into `customizations` to turn everything on at once:
//
//   import { exampleCustomizations } from "./examples";
//   export const customizations: Customizations = { ...exampleCustomizations };
//
// It adds a sidebar link, a Settings tab, an app tab and a More row that all
// point at the example page (which you expose via src/routes/custom/, see
// ExamplePage.tsx).
import { ShoppingBasket } from "lucide-react";
import type { Customizations } from "../types";
import { ExampleSettingsSection } from "./ExampleSettingsSection";

export const exampleCustomizations: Customizations = {
  adminNavLabel: "Our church",
  adminNavItems: [{ to: "/custom/food-pantry", label: "Food Pantry", icon: ShoppingBasket }],
  settingsSections: [
    { id: "food-pantry", label: "Food Pantry", component: ExampleSettingsSection },
  ],
  appTabs: [{ id: "pantry", label: "Pantry", to: "/custom/food-pantry", icon: ShoppingBasket }],
  appMoreItems: [
    {
      to: "/custom/food-pantry",
      label: "Food Pantry",
      help: "Hours and how to get help",
      icon: ShoppingBasket,
    },
  ],
};
