// Runs inside the page: Mozilla's Readability (Apache 2.0) for articles, and post plus comments for Reddit
import { Readability } from '@mozilla/readability';
const inner = e => (e.innerText || e.textContent || '').trim();
const posts = [...document.querySelectorAll('shreddit-post, .thing.link .usertext-body')], comments = [...document.querySelectorAll('shreddit-comment [slot=comment], .comment .usertext-body')];
let text = '', title = document.title;
if (/(^|\.)reddit\.com$/.test(location.hostname) && (posts.length === 1 || comments.length)) text = posts.slice(0, 1).map(inner).concat(comments.length ? ['Comments:'] : [], comments.map(inner)).join('\n');
if (text.length < 200) { const a = new Readability(document.cloneNode(true)).parse(); if (a) { title = a.title || title; const d = new DOMParser().parseFromString(a.content, 'text/html'); d.querySelectorAll('p,li,h1,h2,h3,h4,blockquote,pre,tr,div').forEach(e => e.append('\n')); text = d.body.textContent; } }
if (text.length < 600) { const all = inner(document.body); if (all.length > text.length * 3) text = all; }
globalThis.__perch = { title, text };
