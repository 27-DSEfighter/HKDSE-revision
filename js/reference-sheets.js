import { t } from "./i18n.js";

const PHYSICS_SHEET = {
  buttonKey: "btn_formula_physics",
  title: "HKDSE Physics — Data, Formulae & Relationships",
  subtitle: "Reference sheet for Physics practice",
  html: `
    <section class="space-y-2">
      <h4 class="text-xs font-bold uppercase tracking-wide text-blue-700 dark:text-blue-400 border-b border-blue-100 dark:border-blue-900 pb-1">Data</h4>
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1.5 text-xs">
        <div>Molar gas constant: <strong>R = 8.31 J mol⁻¹ K⁻¹</strong></div>
        <div>Avogadro constant: <strong>N<sub>A</sub> = 6.02 × 10²³ mol⁻¹</strong></div>
        <div>Acceleration due to gravity: <strong>g = 9.81 m s⁻²</strong></div>
        <div>Gravitational constant: <strong>G = 6.67 × 10⁻¹¹ N m² kg⁻²</strong></div>
        <div>Speed of light in vacuum: <strong>c = 3.00 × 10⁸ m s⁻¹</strong></div>
        <div>Charge of electron: <strong>q<sub>e</sub> = 1.60 × 10⁻¹⁹ C</strong></div>
        <div>Electron rest mass: <strong>m<sub>e</sub> = 9.11 × 10⁻³¹ kg</strong></div>
        <div>Permittivity of free space: <strong>ε₀ = 8.85 × 10⁻¹² C² N⁻¹ m⁻²</strong></div>
        <div>Permeability of free space: <strong>μ₀ = 4π × 10⁻⁷ H m⁻¹</strong></div>
        <div>Atomic mass unit: <strong>u = 1.661 × 10⁻²⁷ kg (≈ 931 MeV)</strong></div>
        <div>Astronomical unit: <strong>AU = 1.50 × 10¹¹ m</strong></div>
        <div>Light year: <strong>ly = 9.46 × 10¹⁵ m</strong></div>
        <div>Parsec: <strong>pc = 3.09 × 10¹⁶ m = 3.26 ly</strong></div>
        <div>Stefan constant: <strong>σ = 5.67 × 10⁻⁸ W m⁻² K⁻⁴</strong></div>
        <div>Planck constant: <strong>h = 6.63 × 10⁻³⁴ J s</strong></div>
      </div>
    </section>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
      <section class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
        <h4 class="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300">Rectilinear Motion &amp; Maths</h4>
        <p>v = u + at &nbsp;|&nbsp; s = ut + ½at² &nbsp;|&nbsp; v² = u² + 2as</p>
        <p>y = mx + c &nbsp;|&nbsp; Arc length = rθ</p>
        <p>Cylinder: A = 2πrh + 2πr², V = πr²h</p>
        <p>Sphere: A = 4πr², V = ⁴⁄₃πr³</p>
        <p class="text-[11px] text-slate-500 dark:text-slate-400">Small angles: sin θ ≈ tan θ ≈ θ (in radians)</p>
      </section>

      <section class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
        <h4 class="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300">A. Heat &amp; Gases</h4>
        <p><strong>A1.</strong> E = mcΔT &nbsp;<span class="text-slate-500 dark:text-slate-400 text-xs">(heating / cooling)</span></p>
        <p><strong>A2.</strong> E = lΔm &nbsp;<span class="text-slate-500 dark:text-slate-400 text-xs">(change of state)</span></p>
        <p><strong>A3.</strong> pV = nRT &nbsp;<span class="text-slate-500 dark:text-slate-400 text-xs">(ideal gas law)</span></p>
        <p><strong>A4.</strong> pV = ⅓Nm c̄² &nbsp;<span class="text-slate-500 dark:text-slate-400 text-xs">(kinetic theory)</span></p>
        <p><strong>A5.</strong> E<sub>K</sub> = 3RT / 2N<sub>A</sub> &nbsp;<span class="text-slate-500 dark:text-slate-400 text-xs">(molecular KE)</span></p>
      </section>

      <section class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
        <h4 class="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300">B. Force &amp; Motion</h4>
        <p><strong>B1.</strong> F = m(Δv/Δt) = Δp/Δt &nbsp;<span class="text-slate-500 dark:text-slate-400 text-xs">(force)</span></p>
        <p><strong>B2.</strong> moment = F × d</p>
        <p><strong>B3.</strong> E<sub>P</sub> = mgh &nbsp;|&nbsp; <strong>B4.</strong> E<sub>K</sub> = ½mv²</p>
        <p><strong>B5.</strong> P = Fv &nbsp;|&nbsp; <strong>B6.</strong> a = v²/r = ω²r</p>
        <p><strong>B7.</strong> F = Gm₁m₂ / r² &nbsp;<span class="text-slate-500 dark:text-slate-400 text-xs">(gravitation)</span></p>
      </section>

      <section class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
        <h4 class="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300">C. Wave Motion &amp; Optics</h4>
        <p><strong>C1.</strong> Δy = λD / a &nbsp;<span class="text-slate-500 dark:text-slate-400 text-xs">(double-slit fringe separation)</span></p>
        <p><strong>C2.</strong> d sin θ = nλ &nbsp;<span class="text-slate-500 dark:text-slate-400 text-xs">(diffraction grating)</span></p>
        <p><strong>C3.</strong> 1/u + 1/v = 1/f &nbsp;<span class="text-slate-500 dark:text-slate-400 text-xs">(single lens equation)</span></p>
      </section>

      <section class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-1.5 md:col-span-2">
        <h4 class="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300">D. Electricity &amp; Magnetism</h4>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
          <p><strong>D1.</strong> F = Q₁Q₂ / (4πε₀r²) <span class="text-slate-500 dark:text-slate-400 text-xs">(Coulomb's law)</span></p>
          <p><strong>D2.</strong> E = Q / (4πε₀r²) <span class="text-slate-500 dark:text-slate-400 text-xs">(E-field of point charge)</span></p>
          <p><strong>D3.</strong> E = V / d <span class="text-slate-500 dark:text-slate-400 text-xs">(parallel plates)</span></p>
          <p><strong>D4.</strong> R = ρl / A <span class="text-slate-500 dark:text-slate-400 text-xs">(resistivity)</span></p>
          <p><strong>D5.</strong> R = R₁ + R₂ <span class="text-slate-500 dark:text-slate-400 text-xs">(series)</span></p>
          <p><strong>D6.</strong> 1/R = 1/R₁ + 1/R₂ <span class="text-slate-500 dark:text-slate-400 text-xs">(parallel)</span></p>
          <p><strong>D7.</strong> P = IV = I²R <span class="text-slate-500 dark:text-slate-400 text-xs">(circuit power)</span></p>
          <p><strong>D8.</strong> F = BQv sin θ <span class="text-slate-500 dark:text-slate-400 text-xs">(moving charge)</span></p>
          <p><strong>D9.</strong> F = BIl sin θ <span class="text-slate-500 dark:text-slate-400 text-xs">(current-carrying wire)</span></p>
          <p><strong>D10.</strong> B = μ₀I / (2πr) <span class="text-slate-500 dark:text-slate-400 text-xs">(long straight wire)</span></p>
          <p><strong>D11.</strong> B = μ₀NI / l <span class="text-slate-500 dark:text-slate-400 text-xs">(long solenoid)</span></p>
          <p><strong>D12.</strong> ε = N(ΔΦ/Δt) <span class="text-slate-500 dark:text-slate-400 text-xs">(induced e.m.f.)</span></p>
          <p><strong>D13.</strong> V<sub>s</sub>/V<sub>p</sub> ≈ N<sub>s</sub>/N<sub>p</sub> <span class="text-slate-500 dark:text-slate-400 text-xs">(transformer)</span></p>
        </div>
      </section>

      <section class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
        <h4 class="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300">E. Radioactivity &amp; Nuclear Energy</h4>
        <p><strong>E1.</strong> N = N₀ e⁻ᵏᵗ &nbsp;<span class="text-slate-500 dark:text-slate-400 text-xs">(radioactive decay)</span></p>
        <p><strong>E2.</strong> t½ = ln 2 / k &nbsp;<span class="text-slate-500 dark:text-slate-400 text-xs">(half-life)</span></p>
        <p><strong>E3.</strong> A = kN &nbsp;<span class="text-slate-500 dark:text-slate-400 text-xs">(activity)</span></p>
        <p><strong>E4.</strong> ΔE = Δmc² &nbsp;<span class="text-slate-500 dark:text-slate-400 text-xs">(mass-energy)</span></p>
      </section>

      <section class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
        <h4 class="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300">Electives</h4>
        <p><strong>Astronomy:</strong> U = -GMm/r &nbsp;|&nbsp; P = σAT⁴ &nbsp;|&nbsp; |Δf/f₀| ≈ v/c ≈ |Δλ/λ₀|</p>
        <p><strong>Atomic World:</strong> ½m<sub>e</sub>v<sub>max</sub>² = hf - φ &nbsp;|&nbsp; E<sub>n</sub> = -13.6/n² eV &nbsp;|&nbsp; λ = h/p = h/mv &nbsp;|&nbsp; θ ≈ 1.22λ/d</p>
        <p><strong>Energy:</strong> E = Φ/A &nbsp;|&nbsp; Q/t = κA(T<sub>H</sub> - T<sub>C</sub>)/d &nbsp;|&nbsp; U = K/d &nbsp;|&nbsp; P = ½ρAv³</p>
        <p><strong>Medical:</strong> power = 1/f &nbsp;|&nbsp; L = 10 log(I/I₀) &nbsp;|&nbsp; Z = ρc &nbsp;|&nbsp; I = I₀e⁻ᵘˣ</p>
      </section>
    </div>
  `
};

const CHEM_SHEET = {
  buttonKey: "btn_formula_chem",
  title: "HKDSE Chemistry — Quick Data & Atomic Masses",
  subtitle: "Common RAM values, constants, and key relations (Elements 1–36 + common metals)",
  html: `
    <section class="space-y-2">
      <h4 class="text-xs font-bold uppercase tracking-wide text-blue-700 dark:text-blue-400 border-b border-blue-100 dark:border-blue-900 pb-1">Key Constants</h4>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
        <div>Avogadro constant: <strong>L = 6.02 × 10²³ mol⁻¹</strong></div>
        <div>Molar volume at r.t.p.: <strong>24.0 dm³ mol⁻¹</strong></div>
        <div>Molar volume at s.t.p.: <strong>22.4 dm³ mol⁻¹</strong></div>
        <div>Ideal gas constant: <strong>R = 8.31 J mol⁻¹ K⁻¹</strong></div>
      </div>
    </section>
    <section class="space-y-2">
      <h4 class="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700 pb-1">Common Relative Atomic Masses (H = 1.0)</h4>
      <div class="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-1.5 text-xs">
        ${[
          ["1 H","1.0"],["2 He","4.0"],["3 Li","6.9"],["4 Be","9.0"],["5 B","10.8"],["6 C","12.0"],
          ["7 N","14.0"],["8 O","16.0"],["9 F","19.0"],["10 Ne","20.2"],["11 Na","23.0"],["12 Mg","24.3"],
          ["13 Al","27.0"],["14 Si","28.1"],["15 P","31.0"],["16 S","32.1"],["17 Cl","35.5"],["18 Ar","40.0"],
          ["19 K","39.1"],["20 Ca","40.1"],["24 Cr","52.0"],["25 Mn","54.9"],["26 Fe","55.8"],["29 Cu","63.5"],
          ["30 Zn","65.4"],["35 Br","79.9"],["47 Ag","107.9"],["53 I","126.9"],["56 Ba","137.3"],["82 Pb","207.2"]
        ].map(([sym, mass]) => `<div class="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 flex justify-between"><strong>${sym}</strong><span class="text-slate-500 dark:text-slate-400">${mass}</span></div>`).join("")}
      </div>
    </section>
    <section class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-1 text-xs">
      <h4 class="font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300">Quick Formulae</h4>
      <p><strong>n = m / M</strong> &nbsp;|&nbsp; <strong>n = MV</strong> (V in dm³) &nbsp;|&nbsp; <strong>ΔH = ΣΔH<sub>f</sub>(products) − ΣΔH<sub>f</sub>(reactants)</strong></p>
      <p><strong>pH = −log₁₀[H⁺(aq)]</strong> &nbsp;|&nbsp; <strong>K<sub>c</sub> = [C]<sup>c</sup>[D]<sup>d</sup> / ([A]<sup>a</sup>[B]<sup>b</sup>)</strong> &nbsp;|&nbsp; <strong>q = mcΔT</strong></p>
    </section>
  `
};

const MATHS_SHEET = {
  buttonKey: "btn_formula_maths",
  title: "HKDSE Mathematics — Core Formulae Summary",
  subtitle: "Quick reference for Compulsory Part practice",
  html: `
    <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
      <section class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
        <h4 class="font-bold uppercase tracking-wide text-blue-700 dark:text-blue-400">Algebra &amp; Sequences</h4>
        <p>Quadratic formula: <strong>x = (−b ± √(b² − 4ac)) / 2a</strong></p>
        <p>AS: <strong>T<sub>n</sub> = a + (n − 1)d</strong> &nbsp;|&nbsp; <strong>S<sub>n</sub> = (n/2)(2a + (n − 1)d)</strong></p>
        <p>GS: <strong>T<sub>n</sub> = ar<sup>n−1</sup></strong> &nbsp;|&nbsp; <strong>S<sub>∞</sub> = a / (1 − r)</strong> (|r| &lt; 1)</p>
      </section>
      <section class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
        <h4 class="font-bold uppercase tracking-wide text-blue-700 dark:text-blue-400">Trigonometry &amp; Mensuration</h4>
        <p>Sine rule: <strong>a/sin A = b/sin B = c/sin C</strong></p>
        <p>Cosine rule: <strong>a² = b² + c² − 2bc cos A</strong></p>
        <p>Triangle area: <strong>½ab sin C</strong> &nbsp;|&nbsp; Cone V: <strong>⅓πr²h</strong> &nbsp;|&nbsp; Sphere V: <strong>⁴⁄₃πr³</strong></p>
      </section>
      <section class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-1.5 md:col-span-2">
        <h4 class="font-bold uppercase tracking-wide text-blue-700 dark:text-blue-400">Coordinate Geometry &amp; Probability</h4>
        <p>Distance: <strong>√((x₂−x₁)² + (y₂−y₁)²)</strong> &nbsp;|&nbsp; Circle: <strong>(x−h)² + (y−k)² = r²</strong> &nbsp;|&nbsp; Straight line: <strong>Ax + By + C = 0</strong> (m = −A/B)</p>
        <p><strong>P(A ∪ B) = P(A) + P(B) − P(A ∩ B)</strong> &nbsp;|&nbsp; <strong>P(A | B) = P(A ∩ B) / P(B)</strong> &nbsp;|&nbsp; <strong>z = (x − μ) / σ</strong></p>
      </section>
    </div>
  `
};

export function getReferenceSheetForSubject(subject) {
  if (!subject) return null;
  const hay = `${subject.id || ""} ${subject.name || ""}`.toLowerCase();
  if (/phys|物理/.test(hay)) return { ...PHYSICS_SHEET, buttonLabel: t(PHYSICS_SHEET.buttonKey) };
  if (/chem|化學/.test(hay)) return { ...CHEM_SHEET, buttonLabel: t(CHEM_SHEET.buttonKey) };
  if (/math|m1|m2|數學/.test(hay)) return { ...MATHS_SHEET, buttonLabel: t(MATHS_SHEET.buttonKey) };
  return null;
}
