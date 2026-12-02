import assert from "node:assert/strict";
import { toMarkdown } from "../html.mjs";

// Minified documentation pages leave out optional end tags. A dropped <nav> whose <li>s are never
// closed must still end at its own </nav>, so the article after it is read.
const page = `<html><body><main><article><div><nav aria-label=Breadcrumbs><ul><li><a href=/>Home</a><li><span>Guards</span><li><span>Night Watch</span></ul></nav></div>
<div><button type=button>On this page</button></div>
<div class=markdown><header><h1>The Night Watch</h1></header><p>The Night Watch patrols the Shades after dark and answers to the Patrician.</p><p>Its sergeant keeps the duty roster.</div></article></main></body></html>`;

const md = toMarkdown(page).text;
assert.match(md, /# The Night Watch/, "the heading after the dropped nav is read");
assert.match(md, /patrols the Shades after dark/, "the article's text after the dropped nav is read");
assert.match(md, /keeps the duty roster/, "a paragraph with no end tag is read");
assert.doesNotMatch(md, /On this page|Guards/, "the dropped nav and button stay out");
console.log("html: ok");
