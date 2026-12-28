import {markup} from '../cloud/app/markup.ts';
import {rmSync,mkdirSync,copyFileSync,writeFileSync} from 'node:fs';
rmSync('dist',{recursive:true,force:true});
mkdirSync('dist');
for(const name of ['console.js','sw.js','favicon.svg','manifest.webmanifest'])
  copyFileSync('cloud/public/'+name,'dist/'+name);
copyFileSync('cloud/app/globals.css','dist/globals.css');
copyFileSync('deploy/login.js','dist/login.js');
writeFileSync('dist/index.html',`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AgentFlow | Review console</title>
<link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/favicon.svg">
<link rel="stylesheet" href="/globals.css">
<style>
#entry{display:grid;min-height:100dvh;place-items:center;padding:22px}
#entry form{width:min(100%,390px);display:grid;gap:18px;background:var(--panel);padding:32px;border:1px solid var(--edge);border-radius:20px}
#entry label{display:grid;gap:6px}#entry input,#accountBox textarea{width:100%;margin:0}
#entry button{background:var(--accent);color:#171421;font-weight:bold;justify-content:center}
#entry p,#entry h1{margin:0}#entry p{color:var(--dim)}#accountBox{max-width:min(92vw,480px)}
</style></head><body>
<section id="entry"><form id="signIn">
<img src="/favicon.svg" width="38" alt=""><h1>AgentFlow</h1>
<p id="notice" role="status">Checking your session…</p>
<label>Email<input name="email" type="email" autocomplete="username" required></label>
<label>Password<input name="password" type="password" autocomplete="current-password" required></label>
<button disabled>Sign in</button></form></section>
<template id="workspace">${markup.replace('<div class="lower">','<div class="lower"><button id="accountBtn">Account &amp; MCP</button>')}
<dialog id="accountBox"><h2>Account &amp; MCP</h2>
<p id="signedAs"></p><button id="logoutBtn">Sign out</button>
<h3>Agent connection</h3><p id="endpoint"></p>
<p>Use the token as a Bearer credential. It lets an agent propose work, check status and run due schedules. Creating a token replaces your previous one.</p>
<button id="rotateBtn">Create token</button> <button id="revokeBtn">Revoke</button>
<textarea aria-label="MCP token" readonly hidden id="clientKey"></textarea><p id="clientNotice" role="status"></p>
<form method="dialog"><button>Close</button></form></dialog></template>
<script type="module" src="/login.js"></script></body></html>`);
