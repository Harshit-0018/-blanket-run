import React from "react";
export default function Hills() {
  return (
    <svg
      className="hills"
      viewBox="0 0 660 260"
      preserveAspectRatio="xMaxYMax meet"
      aria-hidden="true"
    >
      <defs>
        <g id="fir">
          <path d="M0 0l-14 37h6l-13 29h8l-14 31h54L13 66h8L8 37h6Z" />
          <path fill="#ffffff55" d="M0 0l-14 37 9-4-16 33 16-7-22 38L0 84Z" />
        </g>
        <g id="house">
          <path fill="#ffd099" d="M0 40L40 0l40 40v52H0Z" />
          <path fill="#b45135" d="M80 40h70v52H80z" />
          <path fill="#eb794c" d="M40 0h75l42 44H80Z" />
          <path
            stroke="#fffae6"
            strokeWidth="8"
            fill="none"
            d="M-5 43L40 0h75l42 44"
          />
          <path
            fill="#204f48"
            d="M28 92V54h23v38zM96 54h15v19H96zm27 0h15v19h-15z"
          />
          <circle cx="40" cy="31" r="8" fill="#fff4b7" />
        </g>
      </defs>
      <circle cx="450" cy="80" r="51" fill="#ffcc82" />
      <path
        fill="#6baba0"
        d="M0 244L231 76l60 40L355 48l105 95L590 23l70 61v176H0"
      />
      <path
        fill="#ddedda"
        d="M178 115l53-39 54 36-45-14-15 19-7-19zm120-7 57-60 61 55-46-20-17 13-11-15zm204-4 88-81 70 61-62-27-15 25-9-21z"
      />
      <path fill="#397b73" d="M0 260Q147 105 320 141T660 94V260" />
      {Array.from({ length: 27 }, (_, i) => (
        <use
          key={i}
          href="#fir"
          fill="#265f58"
          transform={
            "translate(" +
            (130 + i * 21) +
            " " +
            (136 + 19 * Math.sin(i * 8)) +
            ") scale(" +
            (0.44 + (i % 5) / 12) +
            ")"
          }
        />
      ))}
      <path fill="#c3dfce" d="M0 260Q206 119 393 179T660 160v100" />
      <use href="#house" transform="translate(270 128) scale(.6)" />
      <use href="#house" transform="translate(406 106) scale(.88)" />
      <path fill="#f8f5e6" d="M0 260Q265 207 423 189T660 218V260" />
      <path
        fill="#edb56b"
        d="M433 184q-120 27-29 38t-5 38h99q36-33-66-43t13-33"
      />
      {[90, 134, 198, 235, 558, 605, 654].map((x, i) => (
        <use
          key={x}
          href="#fir"
          fill="#113f39"
          transform={
            "translate(" +
            x +
            " 254) scale(" +
            (0.67 + (i % 3) * 0.29) +
            ") translate(0 -97)"
          }
        />
      ))}
      {Array.from({ length: 53 }, (_, i) => (
        <circle
          key={i}
          cx={100 + ((i * 113) % 555)}
          cy={(i * 37) % 200}
          r={(i % 3) * 0.7 + 0.6}
          fill="#fff9"
        />
      ))}
    </svg>
  );
}
