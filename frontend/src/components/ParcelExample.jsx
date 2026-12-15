import React, {useState} from 'react';

// The example is a diagram in local metres, independent of the municipal GIS.
// The ground transform projects one metre to (16, 8) and (-16, 8) on screen.
export default function ParcelExample() {
  const [expanded, setExpanded] = useState(false);
  const footprint = expanded ? 92 : 80;
  return (
    <figure className="parcel-study" aria-labelledby="study-caption">
      <figcaption id="study-caption">
        <span>Predio ficticio</span>
        <div role="group" aria-label="Comparar la huella del ejemplo">
          <button type="button" aria-pressed={!expanded} onClick={() => setExpanded(false)}>Actual</button>
          <button type="button" aria-pressed={expanded} onClick={() => setExpanded(true)}>Con ampliación</button>
        </div>
      </figcaption>
      <svg className="study-drawing" viewBox="0 0 700 405" role="img" aria-label={`Ejemplo de un terreno de 20 por 15 metros con retiros ilustrativos. Casa de 80 metros cuadrados${expanded ? ' y ampliación de 12 metros cuadrados' : ''}.`}>
        <defs>
          <pattern id="metres" width="1" height="1" patternUnits="userSpaceOnUse">
            <path d="M0 1V0H1" fill="none" stroke="#548573" strokeWidth=".045"/>
          </pattern>
          <pattern id="tiles" width="5" height="9" patternUnits="userSpaceOnUse" patternTransform="skewX(-21)">
            <path d="M1 0V9M0 8H5" fill="none" stroke="#883d2b" strokeWidth=".8"/>
            <path d="M2 0V8" stroke="#edab83" strokeWidth=".9"/>
          </pattern>
          <pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
            <path d="M1 0V7" stroke="#134f49" strokeWidth="1.4"/>
          </pattern>
          <g id="cypress">
            <path d="M0 1 54 -7 50 -12 -6 -7Z" fill="#325e4a" opacity=".18"/>
            <path d="M0 0V-51" stroke="#583d2b" strokeWidth="4"/>
            <path d="M0 -10C-22 -12 -13 -58 -7 -77Q-2 -99 3 -96Q14 -87 15 -39Q17 -9 0 -10Z" fill="#508161"/>
            <path d="M0 -10Q10 -25 4 -43Q-2 -54 3 -96Q14 -87 15 -39Q17 -9 0 -10Z" fill="#225344"/>
            <path d="M-10 -29Q-8 -74 -2 -82M-6 -21L-6 -44" fill="none" stroke="#95ac73" strokeWidth="1.8"/>
          </g>
          <g id="window">
            <path d="M0 0H26V27H0Z" fill="#204a44" stroke="#fbf9e8" strokeWidth="3"/>
            <path d="M3 4H24V25H3Z" fill="#739d95"/>
            <path d="M3 23 18 4H23L8 23ZM16 25 24 13V20L20 25Z" fill="#acc5ad"/>
            <path d="M13 0V27M0 9H26" fill="none" stroke="#204a44" strokeWidth="2"/>
            <path d="M-3 28H29" stroke="#846349" strokeWidth="2"/>
          </g>
        </defs>

        {/* Plot boundaries and setbacks, measured in metres. */}
        <g transform="matrix(16 8 -16 8 310 70)">
          <g fill="none" stroke="#cbd3c7" strokeWidth=".06">
            <path d="M-14 0H36M-14 15H36M0 -12V29M20 -12V29M-14 19H36M-14 -3H36M-3 -12V29M23 -12V29"/>
            <path d="M-9 17H36M-1.5 16V-8M21.5 16V-8" strokeDasharray=".55 .65"/>
          </g>
          <path d="M0 0H20V15H0Z" fill="#c9d9b5"/>
          <path d="M0 0H20V15H0Z" fill="url(#metres)"/>
          <path d="M2 2H18V13H2Z" fill="none" stroke="#366d5d" strokeWidth=".087" strokeDasharray=".32 .28"/>
          <path d="M4 4 7 1H17V10L14 12H4Z" fill="#365739" opacity=".19"/>
          <path d="M9 12V15" stroke="#f6f2df" strokeWidth="2.1" strokeDasharray=".4 .09"/>
          <path d="M0 0H20V15H0Z" fill="none" stroke="#165c4a" strokeWidth=".16"/>
        </g>
        <g fill="white" stroke="#165c4a" strokeWidth="2.5">
          <circle cx="310" cy="70" r="4.5"/><circle cx="630" cy="230" r="4.5"/>
          <circle cx="390" cy="350" r="4.5"/><circle cx="70" cy="190" r="4.5"/>
        </g>
        <use href="#cypress" transform="translate(263 123) scale(.91)"/>
        <use href="#cypress" transform="translate(229 138) scale(1.1)"/>
        <use href="#cypress" transform="translate(512 218) scale(.98)"/>
        <use href="#cypress" transform="translate(542 231) scale(1.19)"/>
        <use href="#cypress" transform="translate(565 243) scale(.78)"/>

        {/* 10 × 8 m main footprint, front and gable elevations. */}
        <g transform="matrix(1 .5 0 1 182 144)">
          <path d="M0 0H160V54H0Z" fill="#f6edcd" stroke="#7f795c"/>
          <path d="M0 0H160V9H0Z" fill="#dbcead"/>
          <path d="M0 49H160V54H0Z" fill="#aa9274"/>
          <use href="#window" x="15" y="13"/><use href="#window" x="119" y="13"/>
          <path d="M66 54V12H94V54" fill="#5a3e2d" stroke="#fffbe8" strokeWidth="3"/>
          <path d="M69 54V15H92V54" fill="#936046"/>
          <path d="M73 17H88V34H73Z" fill="#365349"/>
          <circle cx="87" cy="41" r="1.8" fill="#f9cf79"/>
          <path d="M61 54H100" stroke="#604636" strokeWidth="3"/>
        </g>
        <g transform="matrix(1 -.5 0 1 342 224)">
          <path d="M0 54V0L64 -31 128 0V54Z" fill="#c4bd9f" stroke="#807e64"/>
          <path d="M0 0 64 -31 128 0V7L64 -22 0 8Z" fill="#999378"/>
          <circle cx="64" cy="-7" r="8" fill="#365349" stroke="#ece5c8" strokeWidth="3"/>
          <path d="M0 49H128V54H0Z" fill="#87745a"/>
          <use href="#window" x="17" y="14"/><use href="#window" x="84" y="14"/>
        </g>
        <path d="M171 145 241 74 410 157 482 160V166L410 163 340 233 171 150Z" fill="#70412e"/>
        <path d="M171 145 241 74 410 157 340 228Z" fill="#c76643"/>
        <path d="M171 145 241 74 410 157 340 228Z" fill="url(#tiles)"/>
        <path d="M171 145 241 74 410 157 340 228Z" stroke="#ad5033" strokeWidth="2.2" fill="none"/>
        <path d="M241 74 410 157 482 160" stroke="#dd8054" strokeWidth="4" fill="none"/>

        {expanded && <g>
          {/* 3 × 4 m proposed addition, sharing the side wall. */}
          <path d="M342 278V231L390 255V302Z" fill="#83c1aa" stroke="#165649" strokeWidth="1.8"/>
          <path d="M390 302V255L454 223V270Z" fill="#55967d" stroke="#165649" strokeWidth="1.8"/>
          <path d="M342 231 406 199 454 223 390 255Z" fill="#d8edde" stroke="#165649" strokeWidth="1.8"/>
          <path d="M342 231 406 199 454 223 390 255Z" fill="url(#hatch)"/>
          <path d="M405 226 428 189H501" fill="none" stroke="#164f43" strokeWidth="2"/>
          <circle cx="405" cy="226" r="4" fill="#164f43"/>
          <rect x="433" y="168" width="90" height="36" fill="#164f43"/>
          <text x="478" y="193" fill="white" textAnchor="middle" fontSize="20" fontWeight="650">+12 m²</text>
        </g>}
        <use href="#cypress" transform="translate(162 217) scale(.88)"/>
        <use href="#cypress" transform="translate(132 208) scale(.67)"/>
        <g stroke="#426859" strokeWidth="1.25" fill="none">
          <path d="M62 194 30 210M382 354 350 370M638 234 670 250M398 354 430 370"/>
          <path d="M34 204 354 364M423 366 663 246"/>
        </g>
        <g textAnchor="middle" fontSize="21" fontWeight="600" fill="#164f43" stroke="#f5f5ec" strokeWidth="10" paintOrder="stroke">
          <text transform="translate(191 290) rotate(26.565)">20 m</text>
          <text transform="translate(546 312) rotate(-26.565)">15 m</text>
        </g>
      </svg>
      <dl aria-live="polite" aria-atomic="true">
        <div><dt>Terreno</dt><dd>300 m²</dd></div>
        <div><dt>Huella {expanded ? 'propuesta' : 'actual'}</dt><dd>{footprint} m²</dd></div>
        <div><dt>Área libre</dt><dd>{300 - footprint} m²</dd></div>
      </dl>
    </figure>
  );
}
