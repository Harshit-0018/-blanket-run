import React from "react";

// Shared, self-contained winter landscape for the sign-in and drive headers.
export default function Hills() {
  return (
    <svg className="hills" viewBox="0 0 680 260" preserveAspectRatio="xMaxYMax meet" aria-hidden="true">
      <circle cx="465" cy="87" r="63" fill="#ffbe70"/>
      <path fill="#b6d7cb" d="M0 220L155 122l58 18L348 44l115 78 117-66 100 58v146H0Z"/>
      <path fill="#fbfffa" d="M262 105l86-61 75 51-47-17 5 14-36-25-37 29 7-15Z"/>
      <path fill="#83b5a5" d="M0 224Q245 98 381 139T680 83v177H0Z"/>
      {Array.from({length:32},(_,i)=>(
        <circle key={i} cx={65+i*83%608} cy={10+i*53%138} r={1+i%3/2} fill="white"/>
      ))}
      <path fill="#f9fcf6" d="M0 227Q220 122 404 181Q523 210 680 147v113H0Z"/>
      <path fill="#cee5db" d="M0 250Q165 172 389 218T680 180v80H0Z"/>
      {[125,168,209,252,305,558,630,677].map((x,i)=>(
        <g key={x} transform={`translate(${x} ${185+i%3*10}) scale(${0.56+i%4*.17})`}>
          <path fill={i%2?"#275f54":"#417e6e"} d="M-4 5v-19h-34l20-38h-10l19-34h-7L0-121l17 35h-7l19 34H18l21 38H4V5Z"/>
          <path fill="#edf6ee" d="M0-121l17 35-17-10-16 10Zm-9 35-19 34 23-12-13 2Z"/>
        </g>
      ))}
      <g transform="translate(398 107)">
        <path fill="#ce653c" d="M0 39L47 0h92l42 39v48H0Z"/>
        <path fill="#ffcf8a" d="M0 39 47 0l43 39v48H0Z"/>
        <path fill="#204c43" d="M47 0h94l50 43H92ZM29 87V49h27v38Z"/>
        <path fill="none" stroke="#fff" strokeWidth="9" strokeLinejoin="round" d="M-9 44 47-3h94l51 46M47-3l47 46"/>
        <path fill="#fff1b7" d="M108 54h19v19h-19zm37 0h19v19h-19z"/>
        <circle cx="45" cy="27" r="8" fill="#fff"/>
      </g>
      <path fill="#fff" d="M30 260q137-59 355-42t295-15v57Z"/>
      <g transform="translate(223 139)">
        <ellipse cx="89" cy="93" rx="115" ry="6" fill="#bad7ce"/>
        <rect x="0" y="0" width="119" height="78" rx="10" fill="#176b52"/>
        <path fill="#ff9855" d="M118 19h35l24 33 14 5v22h-73Z"/>
        <path fill="#173f38" d="M128 27h21l16 24h-37Z"/>
        <path fill="#fff" d="M59 57 39 37c-13-16 10-27 20-13 10-14 33-3 20 13Z"/>
        <path stroke="#153d35" strokeWidth="6" strokeLinecap="round" d="M0 77h191"/>
        {[35,150].map(x=><g key={x}><circle cx={x} cy="78" r="17" fill="#173c36"/><circle cx={x} cy="78" r="7" fill="#dbece6"/></g>)}
      </g>
    </svg>
  );
}
