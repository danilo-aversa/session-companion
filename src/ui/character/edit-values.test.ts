import {describe,it,expect} from "vitest";
import {parseIntegerDraft,formatModifier,resourcePercent,parseHpDraft,stepIntegerValue} from "./edit-values";
describe("Character UI presentation boundaries",()=>{
 it("does not convert empty, exponent, fraction or whitespace drafts to zero",()=>{
  for(const text of [""," ","1e2","1.5"," 2","2 ","NaN","Infinity","9007199254740992"])expect(parseIntegerDraft(text,0,1000000)).toBeNull();
 });
 it("accepts bounded exact integer and explicit zero",()=>{expect(parseIntegerDraft("0",0,10)).toBe(0);expect(parseIntegerDraft("10",0,10)).toBe(10);expect(parseIntegerDraft("11",0,10)).toBeNull();expect(parseIntegerDraft("-1",0,10)).toBeNull();});
 it("never conflates missing and zero stat",()=>{expect(formatModifier(null)).toBeNull();expect(formatModifier(0)).toBe("+0");expect(formatModifier(-2)).toBe("-2");});
 it("validates the HP draft atomically",()=>{expect(parseHpDraft("12","15","2",100)).toEqual({current:12,max:15,temp:2});expect(parseHpDraft("16","15","0",100)).toBeNull();expect(parseHpDraft("","15","0",100)).toBeNull();expect(parseHpDraft("0","0","0",100)).toEqual({current:0,max:0,temp:0});});
 it("allows only directional correction of confirmed values outside a reduced edit range",()=>{expect(stepIntegerValue(4,0,0,-1)).toBe(0);expect(stepIntegerValue(4,0,0,1)).toBeNull();expect(stepIntegerValue(-2,0,10,1)).toBe(0);expect(stepIntegerValue(-2,0,10,-1)).toBeNull();expect(stepIntegerValue(null,0,10,1)).toBeNull();expect(stepIntegerValue(2,0,10,-1)).toBe(1);expect(stepIntegerValue(2,0,10,1)).toBe(3);expect(stepIntegerValue(0,0,10,-1)).toBeNull();expect(stepIntegerValue(10,0,10,1)).toBeNull();expect(stepIntegerValue(NaN,0,10,1)).toBeNull();});
 it("keeps presentation widths finite and bounded",()=>{expect(resourcePercent(5,10)).toBe(50);expect(resourcePercent(5,0)).toBe(0);expect(resourcePercent(NaN,10)).toBe(0);expect(resourcePercent(20,10)).toBe(100);expect(resourcePercent(-1,10)).toBe(0);});
});
