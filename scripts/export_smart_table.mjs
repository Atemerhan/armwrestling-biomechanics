// The portable page bundles the four dependency-free ES modules in dependency order.
import fs from 'node:fs';
import {cadSource} from '../frontend/smart-table/geometry.mjs';
const root=new URL('../frontend/smart-table/',import.meta.url);
const out=new URL('../docs/smart-table/',import.meta.url);
const read=name=>fs.readFileSync(new URL(name,root),'utf8');
const js=['simulation.mjs','geometry.mjs','render.mjs','panel.js'].map(name=>
  read(name).replace(/^import .* from ['"][^'"]+['"];\s*$/gm,'').replace(/^export (?=(?:function|const) )/gm,'')
).join('\n');
const html=read('index.html').replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+read('style.css')+'</style>')
  .replace('<script type="module" src="panel.js"></script>',()=>'<script type="module">'+js+'</script>');
fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(new URL('smart-table.html',out),html);
fs.writeFileSync(new URL('smart-arm-table.scad',out),cadSource());
