import {describe,it,expect} from "vitest";
import {activityLabel,referenceLabel,referenceValue,toolLabel} from "./reference-vocabulary";

describe("Foundry presentation vocabulary",()=>{
 it("decodes known codes only in their semantic context",()=>{
  expect(referenceValue("Type","simpleM","weapon")).toBe("Simple Melee Weapon");
  expect(referenceValue("Type","martialM","weapon")).toBe("Martial Melee Weapon");
  expect(referenceValue("School","enc","spell")).toBe("Enchantment");
  expect(referenceValue("School","con","spell")).toBe("Conjuration");
  expect(referenceValue("Save ability","con")).toBe("Constitution");
  expect(referenceValue("Size","med")).toBe("Medium");
  expect(referenceValue("Armor training","lgt, med, hvy, shl")).toBe("Light Armor, Medium Armor, Heavy Armor, Shields");
  expect(referenceValue("Weapon mastery","sap","weapon")).toBe("Sap");
  expect(referenceValue("Weapon mastery","longsword, shortsword")).toBe("Longsword, Shortsword");
 });
 it("does not rewrite user prose, identifiers, native or unknown values",()=>{
  expect(referenceValue("Languages (custom)","Common (Ravnica), Common (Theros)")).toBe("Common (Ravnica), Common (Theros)");
  expect(referenceValue("Type","homebrewType","weapon")).toBe("homebrewType");
  expect(referenceValue("School","constructor")).toBe("constructor");
  expect(referenceValue("Requirements","med enc")).toBe("med enc");
  expect(referenceValue("Save DC (reference)","@abilities.wis.mod + 8")).toBe("@abilities.wis.mod + 8");
  expect(referenceValue("Activation","1 bonus after hitting a creature")).toBe("1 Bonus Action after hitting a creature");
 });
 it("decodes tools, languages, feature subtypes and property lists",()=>{
  expect(toolLabel("card")).toBe("Playing Cards");
  expect(referenceLabel("Tool: card")).toBe("Tool: Playing Cards");
  expect(referenceValue("Tool: card","wis 1")).toBe("Wisdom · Proficient");
  expect(referenceValue("Languages","common, draconic, elvish")).toBe("Common, Draconic, Elvish");
  expect(referenceValue("Subtype","channelDivinity","feature")).toBe("Channel Divinity");
  expect(referenceValue("Properties","thr, ver, mgc","weapon")).toBe("Thrown, Versatile, Magical");
  expect(activityLabel("save")).toBe("Saving Throw");
 });
});
