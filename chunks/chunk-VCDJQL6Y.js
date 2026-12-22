// SPDX-License-Identifier: AGPL-3.0-only
// The source: About links it; others' code: THIRD-PARTY-NOTICES.md
import{Ra as o}from"./chunk-NBTU4YML.js";import{a as l}from"./chunk-YWHNXMP4.js";var m=l((n,u)=>`${n}:${u}`,"subRef");function b(n,u){let e=/^(.+):(\d+)$/.exec(String(n));return e&&o.has(u?.el(e[1])?.cat)?{id:e[1],sub:Number(e[2])}:null}l(b,"parseSubRef");function c(n,u){if(!n?.length||u==null)return null;let e=0,r=n.length/2-1,i=-1;for(;e<=r;){let t=e+r>>1;n[t*2]<=u?(i=t,e=t+1):r=t-1}return i<0?null:n[i*2+1]}l(c,"ownerAt");export{m as a,b,c};
//# sourceMappingURL=chunk-VCDJQL6Y.js.map
