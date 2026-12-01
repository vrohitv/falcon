import{h as e,m as t,n,p as r,r as i,t as a,w as o}from"./index-D0hXAlrW.js";var s=`
@page { size: auto; margin: 16mm 15mm 18mm; }
html, body { background: #fff !important; margin: 0; height: auto; overflow: visible; }
body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.markdown-doc { max-width: none; margin: 0; padding: 0; font-size: 11pt; }
.markdown pre.md-code { overflow: visible; }
.markdown pre.md-code code { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 9pt; }
.markdown :is(h1, h2, h3, h4, h5, h6) { break-after: avoid; page-break-after: avoid; }
.markdown :is(pre, blockquote, img, tr) { break-inside: avoid; page-break-inside: avoid; }
.markdown .md-table { overflow: visible; }
.markdown img { max-width: 100%; }
.markdown a { color: inherit; }
.markdown .md-code-head { display: none; }
`;function c(){let e=``;for(let t of document.styleSheets)try{for(let n of t.cssRules)e+=n.cssText+`
`}catch{}return e}async function l(l){let u=e(l)??await o(`/api/file?path=`+encodeURIComponent(l)),d=t(u.content,{resolve:i(l),raw:n}),f=document.createElement(`div`);f.innerHTML=d;for(let e of f.querySelectorAll(`img`))e.removeAttribute(`loading`);await a(f);let p=(l.split(`/`).pop()||l).replace(/\.(md|markdown|mdx?)$/i,``);return`<!doctype html><html data-theme="light" lang="en"><head><meta charset="utf-8"><title>${r(p)}</title><style>${c()}</style><style>${s}</style></head><body><article class="markdown markdown-doc">${f.innerHTML}</article></body></html>`}var u=!1;async function d(e){if(u)return;u=!0;let t=document.createElement(`iframe`);try{let n=await l(e);t.className=`print-frame`,t.setAttribute(`aria-hidden`,`true`),t.tabIndex=-1,t.style.cssText=`position:fixed;left:-10000px;top:0;width:800px;height:600px;border:0;visibility:hidden`;let r=new Promise(e=>t.addEventListener(`load`,()=>e(),{once:!0}));t.srcdoc=n,document.body.append(t),await r;let i=t.contentWindow,a=t.contentDocument;await Promise.race([Promise.all([a.fonts?.ready,...[...a.images].map(e=>e.complete?null:e.decode().catch(()=>{}))]),new Promise(e=>setTimeout(e,5e3))]),i.focus(),i.print()}finally{setTimeout(()=>t.remove(),1e3),u=!1}}export{d as printMarkdown};