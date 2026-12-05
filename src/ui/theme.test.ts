import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./styles.css", import.meta.url), "utf8");
const tokens = (selector: string) => {
  const block = css.split(selector + " {")[1]?.split("}")[0];
  if (!block) throw new Error("Missing theme " + selector);
  return Object.fromEntries([...block.matchAll(/--sc-([\w-]+):\s*(#[\da-f]{6})(?![\da-f])/gi)]
    .map(match => [match[1]!, match[2]!]));
};
const light = tokens(".sc-theme");
const dark = {...light, ...tokens('.sc-theme[data-theme="dark"]')};
const rgb = (hex: string) => {
  if (!/^#[a-f\d]{6}$/i.test(hex)) throw new Error("Invalid color " + hex);
  return [1,3,5].map(i => parseInt(hex.slice(i,i+2),16));
};
const luminance = (hex: string) => rgb(hex).map(x => x/255).map(v => v<=.04045 ? v/12.92 : ((v+.055)/1.055)**2.4);
function ratio(a: string, b: string) {
  const l = (hex: string) => {
    const channels = luminance(hex);
    return channels[0]!*0.2126 + channels[1]!*0.7152 + channels[2]!*0.0722;
  };
  return (Math.max(l(a),l(b))+.05)/(Math.min(l(a),l(b))+.05);
}
const sheen = (hex: string, alpha: number) => "#"+rgb(hex).map(x => Math.round(x*(1-alpha)+255*alpha).toString(16).padStart(2,"0")).join("");

describe("Arcane application token and motion contract (static, not runtime pixels)", () => {
  for (const [name,theme,alpha] of [["Paper",light,.09],["Slate",dark,.10]] as const) {
    it(name+" meets contrast of text, status, focus, control and accent endpoints", () => {
      const pairs: {label:string;value:number;minimum:number}[]=[];
      const add=(fg:string,bg:string,min:number,background=theme[bg])=>{
        const foreground=theme[fg];
        if(!foreground||!background)throw Error("Missing token "+fg+"/"+bg);
        pairs.push({label:fg+"/"+bg,value:ratio(foreground,background),minimum:min});
      };
      for(const bg of ["canvas","surface","elevated","surface-hover","selected","hero-a","hero-b","atmosphere-a","atmosphere-b"]){
        add("text",bg,4.5);add("muted",bg,4.5);add("focus",bg,3);
      }
      for(const bg of ["canvas","surface","elevated","surface-hover","selected","hero-a","hero-b"])add("control-line",bg,3);
      for(const bg of ["accent","accent-end"]){
        add("on-accent",bg,4.5);
        add("on-accent",bg,4.5,sheen(theme[bg]!,alpha));
      }
      add("on-danger","danger",4.5);
      for(const state of ["info","success","error"])add(state+"-text",state+"-bg",4.5);
      expect(pairs).toHaveLength(42);
      expect(pairs.filter(x=>x.value<x.minimum)).toEqual([]);
    });
  }
  it("uses only bounded finite motion and disables it in reduced-motion mode", () => {
    expect(css).toContain("--sc-fast:140ms");
    expect(css).toContain("--sc-enter:180ms");
    expect(css).toContain("--sc-shimmer:420ms");
    expect(css).not.toMatch(/animation(?:-iteration-count)?\s*:[^;{}]*\binfinite\b/i);
    const reduced=css.slice(css.indexOf("@media (prefers-reduced-motion:reduce)"));
    expect(reduced).toContain("transition:none!important");
    expect(reduced).toContain("animation:none!important");
    expect(reduced).toContain("scroll-behavior:auto!important");
    expect(reduced).toContain("::before");expect(reduced).toContain("::after");
  });
  it("snaps semantic colors instead of interpolating inverse palettes", () => {
    const transitions = [...css.matchAll(/(?:^|[;{]\s*)transition\s*:\s*([^;}]+)/gm)].map(match=>match[1]!);
    expect(transitions.length).toBeGreaterThan(0);
    for(const value of transitions)expect(value.trim()).toMatch(/^(box-shadow var\(--sc-fast\)|filter 120ms,transform 120ms|none(?:!important)?)$/);
  });
  it("uses a contemporary sans-serif hierarchy without ornamental color bars", () => {
    expect(css).toContain("--sc-display:var(--sc-font)");
    expect(css).not.toMatch(/Georgia|Times New Roman/);
    for(const selector of [".sc-header::after", ".sc-page-heading::before", ".sc-panel::before,.sc-recovery::before"])
      expect(css).toContain(selector+" {content:none}");
    expect(css).not.toContain("radial-gradient(circle,var(--sc-texture)");
    expect(css).toContain("text-transform:none");
  });
  it("keeps text and the exposed toolbar glyph readable over drafting lines", () => {
    for(const [theme,alpha] of [[light,.12],[dark,.15]] as const) {
      for(const bg of ["canvas","atmosphere-a","atmosphere-b"]) {
        const base=rgb(theme[bg]!);
        const ornament=rgb(theme.ornament!);
        for(const opacity of [0,alpha]) {
          const composite="#"+base.map((v,i)=>Math.round(v*(1-opacity)+ornament[i]!*opacity).toString(16).padStart(2,"0")).join("");
          for(const fg of ["text","muted"])expect(ratio(theme[fg]!,composite)).toBeGreaterThanOrEqual(4.5);
          expect(ratio(theme.focus!,composite)).toBeGreaterThanOrEqual(3);
        }
      }
      expect(ratio(theme["error-text"]!,theme.elevated!)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(theme["error-text"]!,theme["error-bg"]!)).toBeGreaterThanOrEqual(4.5);
    }
    expect(css).toContain("--sc-radius:2px; --sc-panel-radius:4px");
    expect(css).toContain("border:1px solid var(--sc-etched-edge);border-radius:2px");
    expect(css).toContain("box-shadow:inset 0 0 6px var(--sc-etched-hi),0 1px 0 var(--sc-etched-shadow)");
    expect(css).toContain("border-color:var(--sc-accent)");
    expect(css).toContain(".sc-theme .sc-button {border:1px solid ButtonText;background:ButtonFace;color:ButtonText}");
    expect(css).toContain(".sc-drafting-field path,.sc-drafting-field circle {vector-effect:non-scaling-stroke}");
  });
  it("keeps all styling offline and software-owned", () => {
    expect(css).not.toMatch(/@import\b|url\s*\(/i);
    expect(css).toContain("@media (forced-colors:active)");
  });
});
