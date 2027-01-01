import{Hr as e}from"./three.webgpu-1kmDsbZs.js";import{_r as r,o,t}from"./Game-BhOoJ9sQ.js";(function(){let e=document.createElement(`link`).relList;if(e&&e.supports&&e.supports(`modulepreload`))return;for(let e of document.querySelectorAll(`link[rel="modulepreload"]`))r(e);new MutationObserver(e=>{for(let o of e)if(o.type===`childList`)for(let e of o.addedNodes)e.tagName===`LINK`&&e.rel===`modulepreload`&&r(e)}).observe(document,{childList:!0,subtree:!0});function r(e){var r;if(e.ep)return;e.ep=!0;let o=(r={},e.integrity&&(r.integrity=e.integrity),e.referrerPolicy&&(r.referrerPolicy=e.referrerPolicy),r.credentials=e.crossOrigin===`use-credentials`?`include`:e.crossOrigin===`anonymous`?`omit`:`same-origin`,r);fetch(e.href,o).catch(()=>{})}})(),e.prototype.copy=function(e,r=!0){if(this.name=e.name,this.up.copy(e.up),this.position.copy(e.position),this.rotation.order=e.rotation.order,this.quaternion.copy(e.quaternion),this.scale.copy(e.scale),this.matrix.copy(e.matrix),this.matrixWorld.copy(e.matrixWorld),this.matrixAutoUpdate=e.matrixAutoUpdate,this.matrixWorldAutoUpdate=e.matrixWorldAutoUpdate,this.matrixWorldNeedsUpdate=e.matrixWorldNeedsUpdate,this.layers.mask=e.layers.mask,this.visible=e.visible,this.castShadow=e.castShadow,this.receiveShadow=e.receiveShadow,this.frustumCulled=e.frustumCulled,this.renderOrder=e.renderOrder,this.animations=e.animations.slice(),r===!0)for(let r=0;r<e.children.length;r++){let o=e.children[r];this.add(o.clone())}return this};var i=`
╔═ Kaushik DB ══════════╗
║ Thank you for visiting my portfolio, you sneaky developer!
║ Mail      ⇒ kaushikdb2004@gmail.com
║ GitHub    ⇒ https://github.com/NEXxUS-07
║ LinkedIn  ⇒ https://www.linkedin.com/in/kaushikdb
╚═══════════════════════╝

╔═ Credits ═════════════╗
║ Built on open source code under the MIT license ⇒ /folio/license.md
║ Music by Kounine, CC0 ⇒ https://linktr.ee/Kounine
║ Three.js (release: 187) ⇒ https://threejs.org/
║ Rapier ⇒ https://rapier.rs/   Howler.js ⇒ https://howlerjs.com/
╚═══════════════════════╝

╔═ Debug ═══════════════╗
║ You can access the debug mode by adding #debug at the end of the URL and reloading.
║ Press [V] to toggle the free camera.
╚═══════════════════════╝
`,a=``,n=[],s={letter:`color: #ffffff; font: 400 1em monospace;`,pipe:`color: #D66FFF; font: 400 1em monospace;`},c=null;for(let e=0;e<i.length;e++){let r=i[e],o=r.match(/[╔║═╗╚╝╔╝]/)?`pipe`:`letter`;o!==c&&(c=o,a+=`%c`,n.push(s[c])),a+=r}var l=[a,...n];r.install(),o(),addEventListener(`vite:preloadError`,()=>{try{let e=Number(sessionStorage.getItem(`ride-reloaded`)??0);if(Date.now()-e<6e4)return;sessionStorage.setItem(`ride-reloaded`,String(Date.now()))}catch{return}location.reload()}),console.log(...l),new t,location.protocol===`https:`&&fetch(`/api/studio?op=visit`,{method:`POST`,headers:{"Content-Type":`application/json`,"X-Studio":`1`},body:`{"view":"tour"}`}).catch(()=>{});